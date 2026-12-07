export default function PageHeader({ title, subtitle, actions }: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="legacy-page-heading agency-page-heading">
      <div className="agency-heading-copy">
        <h1 className="workspace-title">{title}</h1>
        {subtitle && <p className="workspace-intro">{subtitle}</p>}
      </div>
      {actions && <div className="row-actions">{actions}</div>}
    </header>
  );
}
