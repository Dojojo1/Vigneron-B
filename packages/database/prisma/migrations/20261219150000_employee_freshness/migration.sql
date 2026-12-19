-- Dates des dernières informations reçues : un log plus ancien, relu après coup, ne remplace plus
-- le nom ni le grade d'un employé.
-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "gradeAt" TIMESTAMP(3),
ADD COLUMN     "seenAt" TIMESTAMP(3);
