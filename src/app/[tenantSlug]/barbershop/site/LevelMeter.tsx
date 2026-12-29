interface LevelMeterProps {
  durationInMinutes: number;
  /** En superficies negras los segmentos se invierten. */
  onDark?: boolean;
}

const SEGMENTS = 3;

/** Un segmento por cada 30 minutos, como el medidor de nivel de una consola. */
export function LevelMeter({ durationInMinutes, onDark = false }: LevelMeterProps): React.JSX.Element {
  const filled = Math.min(SEGMENTS, Math.max(1, Math.round(durationInMinutes / 30)));
  const offClass = onDark ? "bg-[#3a3d44]" : "bg-mg-linea";
  const onClass = onDark ? "bg-white" : "bg-mg-piso";

  return (
    <span className="inline-flex gap-[3px] align-middle" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <i
          key={index}
          className={`block h-[14px] w-[9px] rounded-[2px] transition-colors duration-[120ms] motion-reduce:transition-none ${
            index < filled ? onClass : offClass
          }`}
        />
      ))}
    </span>
  );
}
