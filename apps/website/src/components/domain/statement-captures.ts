'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type Tesseract from 'tesseract.js';

import { matchCaptures, type CaptureLine, type ProofTarget } from '@/server/staff/proof';

import { forgetCaptures, loadCaptures, storeCapture } from './capture-store';

/**
 * Captures du relevé du jeu (ADR 0010) : collées (Ctrl+V) ou déposées, lues dans le navigateur
 * (tesseract.js, fichiers servis par le site depuis /ocr). Gardées sur le site pour la semaine
 * (capture-store, ADR 0013) : elles reviennent après un rechargement, sur tout appareil. Chaque
 * ligne du relevé retrouvée sur une capture reçoit sa preuve : la ligne seule, découpée telle quelle
 * dans la capture d'origine. Rien n'est retouché ni redessiné.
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

/**
 * Lignes telles que la lecture les découpe (une par ligne du relevé, sur toute la largeur). Un
 * grand écart entre deux mots marque un changement de colonne : trois espaces. Les signes isolés
 * (petits points du décor lus comme « + » ou « ; ») ne comptent pas pour la hauteur de la ligne.
 */
function rows(lines: readonly { words: readonly OcrWord[] }[], capture: number): CaptureLine[] {
  return lines.flatMap((line) => {
    const words = line.words
      .filter((word) => word.text.trim())
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const solid = words.filter((word) => /[\p{L}\p{N}]/u.test(word.text));
    if (!solid.length) return [];
    return [
      {
        capture,
        text: words
          .map((word, i) => {
            const before = words[i - 1];
            if (!before) return word.text;
            const height = word.bbox.y1 - word.bbox.y0;
            return `${word.bbox.x0 - before.bbox.x1 > height * 2.5 ? '   ' : ' '}${word.text}`;
          })
          .join(''),
        top: Math.min(...solid.map((word) => word.bbox.y0)) / SCALE,
        bottom: Math.max(...solid.map((word) => word.bbox.y1)) / SCALE,
      },
    ];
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

/**
 * La ligne seule, telle quelle dans la capture : de la moitié de l'écart avec la ligne lue au-dessus
 * à la moitié de l'écart avec celle du dessous (là où le jeu trace ses séparations).
 */
async function cut(capture: Capture, line: CaptureLine, neighbours: readonly CaptureLine[]) {
  const { bitmap } = capture;
  const pad = Math.round((line.bottom - line.top) * 0.9);
  const above = neighbours.filter((other) => other.bottom <= line.top).at(-1);
  const below = neighbours.find((other) => other.top >= line.bottom);
  const top = Math.max(0, Math.round(above ? (above.bottom + line.top) / 2 : line.top - pad));
  const bottom = Math.min(
    bitmap.height,
    Math.round(below ? (line.bottom + below.top) / 2 : line.bottom + pad),
  );
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bottom - top;
  canvas
    .getContext('2d')!
    .drawImage(bitmap, 0, top, bitmap.width, canvas.height, 0, 0, bitmap.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Découpage impossible.');
  return { blob, url: URL.createObjectURL(blob) };
}

export function useStatementCaptures(targets: readonly ProofTarget[], week: string) {
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [lines, setLines] = useState<CaptureLine[]>([]);
  const [reading, setReading] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [proofs, setProofs] = useState<Map<string, Proof>>(new Map());
  const worker = useRef<Promise<TesseractWorker> | null>(null);
  const queue = useRef(Promise.resolve());
  const count = useRef(0);
  // Captures déjà sur la page (identifiant du site) : pas relues au chargement.
  const known = useRef(new Set<string>());

  const read = useCallback((images: readonly Blob[]) => {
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
          const lines = (result.data.blocks ?? []).flatMap((block) =>
            block.paragraphs.flatMap((paragraph) => paragraph.lines),
          );
          const name = file instanceof File && file.name ? file.name : `Capture ${index + 1}`;
          setCaptures((list) => {
            const next = [...list];
            next[index] = { bitmap, name };
            return next;
          });
          setLines((list) => [...list, ...rows(lines, index)]);
        } catch {
          setFailed('Une capture n’a pas pu être lue. Réessaie avec une capture nette du relevé.');
        } finally {
          setReading((value) => value - 1);
        }
      });
    }
  }, []);

  const add = useCallback(
    (files: readonly Blob[]) => {
      const images = files.filter((file) => file.type.startsWith('image/'));
      if (!images.length) return false;
      read(images);
      for (const image of images) {
        storeCapture(week, image)
          .then((id) => known.current.add(id))
          .catch((error: unknown) =>
            setFailed(
              `Une capture n’a pas pu être gardée sur le site : ${error instanceof Error ? error.message : 'réessaie'}.`,
            ),
          );
      }
      return true;
    },
    [read, week],
  );

  const reset = useCallback(() => {
    setCaptures((list) => {
      for (const capture of list) capture?.bitmap.close();
      return [];
    });
    count.current = 0;
    known.current = new Set();
    setLines([]);
  }, []);

  const clear = useCallback(() => {
    reset();
    void forgetCaptures(week);
  }, [reset, week]);

  // Les captures gardées pour cette semaine reviennent à l'ouverture de la page.
  useEffect(() => {
    let cancelled = false;
    loadCaptures(week, known.current)
      .then((stored) => {
        if (cancelled || !stored.length) return;
        for (const { id } of stored) known.current.add(id);
        read(stored.map(({ blob }) => blob));
      })
      .catch(() => {
        if (!cancelled)
          setFailed('Les captures gardées n’ont pas pu être chargées. Recharge la page.');
      });
    return () => {
      cancelled = true;
      reset();
    };
  }, [week, read, reset]);

  const { found, extra } = useMemo(() => matchCaptures(targets, lines), [targets, lines]);

  // Une preuve par ligne retrouvée, refaite quand les captures changent.
  useEffect(() => {
    let cancelled = false;
    const made = new Map<string, Proof>();
    void (async () => {
      for (const [id, line] of found) {
        const capture = captures[line.capture];
        if (!capture) continue;
        const neighbours = lines
          .filter((other) => other.capture === line.capture && other !== line)
          .sort((a, b) => a.top - b.top);
        made.set(id, await cut(capture, line, neighbours));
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
