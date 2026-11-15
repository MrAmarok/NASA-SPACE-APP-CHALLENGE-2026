import { TriangleExclamationPoint } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ProvenanceTag } from "@/components/ui/status";
import { formatNumber, formatTime } from "@/lib/format";
import { SOURCES } from "@/lib/hrp";
import type { RadiationStatus } from "@/lib/types";

const DOSIMETER_NOTICE: Record<Exclude<RadiationStatus["dosimeter"]["status"], "ok">, string> = {
  weak_signal: "Votre dosimètre capte mal le signal",
  offline: "Votre dosimètre ne transmet plus",
};

/**
 * Personal dose (cumulative + current rate) and ambient radiation, kept in two
 * separate columns: they are different quantities and are never added together.
 */
export function RadiationCard({ status, dosimeterSimulated }: { status: RadiationStatus; dosimeterSimulated: boolean }) {
  const { dosimeter } = status;
  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-h2 text-fg">Radiation</h2>
        <ProvenanceTag variant="text">
          {dosimeterSimulated ? "Simulée" : "Mesurée"} · dosimètre personnel
        </ProvenanceTag>
      </div>

      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="text-caption-strong text-fg-2">Votre dose</h3>
          <p className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-value-xl text-fg">{formatNumber(status.cumulativeDoseMGy)}</span>
            <span className="text-body text-fg-3">mGy</span>
          </p>
          <p className="text-caption text-fg-3">Cumulée depuis le début de la mission (J{status.missionDay})</p>
          <p className="text-body-sm text-fg-2">En ce moment : {formatNumber(status.doseRateUGyH)} µGy/h</p>
        </div>

        <div aria-hidden className="w-px shrink-0 self-stretch bg-line-subtle max-sm:h-px max-sm:w-full" />

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="text-caption-strong text-fg-2">Radiation ambiante</h3>
          <p className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-value-lg text-fg-2">{formatNumber(status.ambientRateUGyH)}</span>
            <span className="text-body text-fg-3">µGy/h</span>
          </p>
          <p className="text-caption text-fg-3">
            Mesurée par le capteur de l’habitat. Ce n’est pas votre dose : les deux valeurs ne s’additionnent pas.
          </p>
        </div>
      </div>

      <p className="border-t border-line-subtle pt-4 text-caption text-fg-3">
        À bord de l’ISS, les neutrons représentent environ 30 % de la radiation ; des spectromètres dédiés comme le CANS de
        l’Agence spatiale canadienne les mesurent en continu.{" "}
        <a
          href={SOURCES["csa-radiation"].url}
          target="_blank"
          rel="noreferrer"
          className="whitespace-nowrap underline decoration-line-strong underline-offset-2 transition-colors hover:text-fg-2"
        >
          Source ASC
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      </p>

      {dosimeter.status !== "ok" && (
        <div role="status" className="flex items-start gap-3 rounded-md bg-caution/8 p-4">
          <TriangleExclamationPoint className="mt-px size-[18px] shrink-0 text-caution" aria-hidden />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-body-strong text-fg">{DOSIMETER_NOTICE[dosimeter.status]}</p>
            <p className="text-body-sm text-fg-2">
              Dernière donnée reçue à {formatTime(dosimeter.lastPacketAt)}. Vérifiez qu’il est bien porté et à sa place.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}
