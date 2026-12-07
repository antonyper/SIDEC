import { money } from "@/lib/flow-format";

type ReportBarsProps = {
  rows: { label: string; value: number }[];
  vertical?: boolean;
  percentOf?: number;
  maxValue?: number;
};

const cents = (value: number) => Math.max(0, Math.round(value * 100));

export function ReportBars({ rows, vertical, percentOf, maxValue }: ReportBarsProps) {
  const scale = maxValue === undefined
    ? rows.reduce((max, row) => Math.max(max, cents(row.value)), 0)
    : cents(maxValue);

  function display(value: number) {
    const amount = money(value);
    if (percentOf === undefined) return amount;
    const percent = percentOf > 0 ? (100 * value / percentOf).toFixed(0) : 0;
    return `${amount} (${percent}%)`;
  }

  return vertical ? (
    <div className="report-months">
      {rows.map(({ label, value }) => (
        <div className="report-column" key={label}>
          <span>{label}</span>
          <svg className="report-column-bar" preserveAspectRatio="none" aria-hidden="true" viewBox={`0 0 1 ${scale}`}>
            <rect width="1" height={cents(value)} />
          </svg>
          <span>{display(value)}</span>
        </div>
      ))}
    </div>
  ) : (
    <div className="report-bars">
      {rows.map(({ label, value }) => (
        <div className="report-bar" key={label}>
          <div><span>{label}</span><strong>{display(value)}</strong></div>
          <svg preserveAspectRatio="none" aria-hidden="true" viewBox={`0 0 ${scale} 1`}>
            <rect height="1" width={cents(value)} />
          </svg>
        </div>
      ))}
    </div>
  );
}
