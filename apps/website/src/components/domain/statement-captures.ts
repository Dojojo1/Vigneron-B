'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Tesseract from 'tesseract.js';

import { headerOf, matchCaptures, type CaptureLine, type ProofTarget } from '@/server/staff/proof';

/**
 * Captures du relevé du jeu (ADR 0010) : collées (Ctrl+V) ou déposées, lues dans le navigateur
 * (tesseract.js, fichiers servis par le site depuis /ocr), jamais envoyées ni enregistrées. Chaque
 * ligne du relevé retrouvée sur une capture reçoit sa preuve : la bande de la capture d'origine
 * autour de la ligne, sous les titres des colonnes. Rien n'est redessiné.
 */

interface Capture {
  bitmap: ImageBitmap;
  name: string;
}

export interface Proof {
  url: string;
  blob: Blob;
}

/** Agrandi deux fois, en gris et inversé : le texte clair sur fond sombre se lit bien mieux. */
const SCALE = 2;

function prepare(bitmap: ImageBitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width * SCALE;
  canvas.height = bitmap.height * SCALE;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    // Le plus clair des trois canaux : le rouge et le vert des montants ressortent comme le blanc.
    const light = Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    const ink = 255 - Math.min(255, light * 1.6);
    pixels[i] = pixels[i + 1] = pixels[i + 2] = ink;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

interface OcrWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

/** Mots regroupés en lignes d'après leur hauteur : les colonnes du jeu sont très espacées. */
function rows(words: readonly OcrWord[], capture: number): CaptureLine[] {
  const sorted = [...words]
    .filter((word) => word.text.trim())
    .sort((a, b) => a.bbox.y0 + a.bbox.y1 - (b.bbox.y0 + b.bbox.y1));
  const groups: OcrWord[][] = [];
  for (const word of sorted) {
    const middle = (word.bbox.y0 + word.bbox.y1) / 2;
    const last = groups.at(-1);
    const first = last?.[0];
    const height = first ? first.bbox.y1 - first.bbox.y0 : 0;
    if (last && first && Math.abs(middle - (first.bbox.y0 + first.bbox.y1) / 2) < height * 0.6) {
      last.push(word);
    } else {
      groups.push([word]);
    }
  }
  return groups.map((group) => {
    const ordered = group.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    return {
      capture,
      text: ordered.map((word) => word.text).join(' '),
      top: Math.min(...ordered.map((word) => word.bbox.y0)) / SCALE,
      bottom: Math.max(...ordered.map((word) => word.bbox.y1)) / SCALE,
    };
  });
}

type TesseractWorker = Tesseract.Worker;

async function makeWorker() {
  const { createWorker, PSM } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    gzip: true,
    cacheMethod: 'none',
    workerBlobURL: false,
  });
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    preserve_interword_spaces: '1',
  });
  return worker;
}

/** Bande de la capture : titres des colonnes (s'ils y sont), puis la ligne, avec un peu de marge. */
async function cut(capture: Capture, line: CaptureLine, header: CaptureLine | null) {
  const { bitmap } = capture;
  const pad = Math.round((line.bottom - line.top) * 0.9);
  const band = (from: CaptureLine) => {
    const top = Math.max(0, Math.round(from.top - pad));
    const bottom = Math.min(bitmap.height, Math.round(from.bottom + pad));
    return { top, height: bottom - top };
  };
  const parts = [...(header && header.bottom < line.top ? [band(header)] : []), band(line)];
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = parts.reduce((sum, part) => sum + part.height, 0);
  const context = canvas.getContext('2d')!;
  let y = 0;
  for (const part of parts) {
    context.drawImage(
      bitmap,
      0,
      part.top,
      bitmap.width,
      part.height,
      0,
      y,
      bitmap.width,
      part.height,
    );
    y += part.height;
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Découpage impossible.');
  return { blob, url: URL.createObjectURL(blob) };
}

export function useStatementCaptures(targets: readonly ProofTarget[]) {
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [lines, setLines] = useState<CaptureLine[]>([]);
  const [reading, setReading] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [proofs, setProofs] = useState<Map<string, Proof>>(new Map());
  const worker = useRef<Promise<TesseractWorker> | null>(null);
  const queue = useRef(Promise.resolve());
  const count = useRef(0);

  const add = useCallback((files: readonly Blob[]) => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (!images.length) return false;
    setFailed(null);
    setReading((value) => value + images.length);
    for (const file of images) {
      queue.current = queue.current.then(async () => {
        try {
          const bitmap = await createImageBitmap(file);
          const index = count.current++;
          worker.current ??= makeWorker();
          const ocr = await worker.current;
          const result = await ocr.recognize(prepare(bitmap), {}, { blocks: true });
          const words = (result.data.blocks ?? []).flatMap((block) =>
            block.paragraphs.flatMap((paragraph) => paragraph.lines.flatMap((line) => line.words)),
          );
          const name = file instanceof File && file.name ? file.name : `Capture ${index + 1}`;
          setCaptures((list) => {
            const next = [...list];
            next[index] = { bitmap, name };
            return next;
          });
          setLines((list) => [...list, ...rows(words, index)]);
        } catch {
          setFailed('Une capture n’a pas pu être lue. Réessaie avec une capture nette du relevé.');
        } finally {
          setReading((value) => value - 1);
        }
      });
    }
    return true;
  }, []);

  const clear = useCallback(() => {
    for (const capture of captures) capture.bitmap.close();
    count.current = 0;
    setCaptures([]);
    setLines([]);
  }, [captures]);

  const { found, extra } = useMemo(() => matchCaptures(targets, lines), [targets, lines]);

  // Une preuve par ligne retrouvée, refaite quand les captures changent.
  useEffect(() => {
    let cancelled = false;
    const made = new Map<string, Proof>();
    void (async () => {
      for (const [id, line] of found) {
        const capture = captures[line.capture];
        if (!capture) continue;
        made.set(id, await cut(capture, line, headerOf(lines, line.capture)));
      }
      if (cancelled) made.forEach((proof) => URL.revokeObjectURL(proof.url));
      else setProofs(made);
    })();
    return () => {
      cancelled = true;
    };
  }, [found, captures, lines]);

  useEffect(
    () => () => {
      proofs.forEach((proof) => URL.revokeObjectURL(proof.url));
    },
    [proofs],
  );

  useEffect(
    () => () => {
      void worker.current?.then((ocr) => ocr.terminate());
    },
    [],
  );

  return {
    add,
    clear,
    captures: captures.filter(Boolean).length,
    reading,
    failed,
    proofs,
    extra,
  };
}
