import { Link } from 'react-router-dom';
import { useAppServices } from '../../application/useAppServices';
import { buildReadModel } from '../../application/read-model';
import { ArchitectureDiagram } from '../../components/ArchitectureDiagram';
import { PageTitle } from '../../components/PageTitle';
import { StatGrid } from '../../components/StatGrid';
import { SuiteCard } from '../../components/SuiteCard';
export function DashboardPage() {
  const { product, repository } = useAppServices(),
    snapshot = repository.read(),
    model = buildReadModel(snapshot, product);
  return (
    <main className="suite-page review-home">
      <PageTitle
        eyebrow="TREASURY CONTROL"
        title={product.name + ' command center'}
        detail="Check cash availability and reconcile payments before closing the period."
      />
      <nav className="quick-actions" aria-label="Quick actions">
        <Link to="/liquidity-control">Review liquidity</Link>
        <Link to="/reconciliation-control">Reconcile</Link>
        <Link to="/period-governance">Period controls</Link>
      </nav>
      <StatGrid
        items={[
          { label: 'Workspace revision', value: String(model.revision) },
          { label: 'Connected records', value: String(model.totalRecords) },
          { label: 'Domain modules', value: String(product.kinds.length) },
          { label: 'Audit events', value: String(model.auditEvents) },
        ]}
      />
      <details className="architecture">
        <summary>How changes are validated</summary>
        <SuiteCard
          title="Architecture flow"
          detail="Every write follows the same validated application boundary."
        >
          <ArchitectureDiagram />
        </SuiteCard>
      </details>
      <div className="suite-grid">
        {model.byKind.map((item) => (
          <Link
            className="suite-link-card"
            key={item.kind}
            to={`/operations?kind=${encodeURIComponent(item.kind)}`}
          >
            <b>{item.label}</b>
            <strong>{item.count}</strong>
            <small>{item.active} active records</small>
          </Link>
        ))}
      </div>
    </main>
  );
}
