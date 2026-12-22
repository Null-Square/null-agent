import { useNavigate } from 'react-router-dom';
import {
  FacetSelect,
  ListEmptyState,
  ListMetrics,
  ListPageShell,
  ListSkeleton,
  QueryBar,
  RecordTable,
  SeverityBadge,
} from '@null-ai/design-tokens/ui';
import { LIST_LIMIT, useAssetsQuery } from '@/modules/security-ops/api';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import type { Asset } from '@/modules/security-ops/types';
import { NextStepButton } from '@/modules/security-ops/ui/NextStepButton';
import { useListFilters } from '@shared/hooks/useListFilters';
import { formatDay } from '@shared/lib/formatDay';
import { ListLimitNote } from '@shared/ui/ListLimitNote';
import { LoadError } from '@shared/ui/LoadState';
import { AssetKindBadge } from './components/AssetKindBadge';

const FILTERS = {
  kind: ['all', 'domain', 'ip', 'cloud_resource'],
  focus: ['all', 'critical', 'high', 'medium', 'low'],
} as const;

const focusRank = (label?: string | null): number => {
  switch (label) {
    case 'critical':
      return 4;
    case 'high':
      return 3;
    case 'medium':
      return 2;
    case 'low':
      return 1;
    default:
      return 0;
  }
};


const sortAssetsByFocus = (left: Asset, right: Asset): number => {
  const focusDelta = (right.focus?.score ?? 0) - (left.focus?.score ?? 0);
  if (focusDelta !== 0) return focusDelta;
  const focusRankDelta = focusRank(right.focus?.label) - focusRank(left.focus?.label);
  if (focusRankDelta !== 0) return focusRankDelta;
  const dateA = left.firstSeenAt ? new Date(left.firstSeenAt).getTime() : 0;
  const dateB = right.firstSeenAt ? new Date(right.firstSeenAt).getTime() : 0;
  return dateB - dateA;
};

/** What is known about an asset beyond its name: its tags, or why it is worth a look. */
const assetContextLine = (asset: Asset): string | undefined => asset.tags.join(', ') || asset.focus?.reasons?.[0];

export default function AssetsPage() {
  const navigate = useNavigate();
  const { activeScopeId } = useScope();
  const paths = useAppPaths();
  const { search, setSearch, filters, setFilter, finds, isNarrowed, clear } = useListFilters(FILTERS);

  const { data: assets, isLoading, error, refetch } = useAssetsQuery({ scopeId: activeScopeId });
  const rawAssets = assets ?? [];
  const isCut = rawAssets.length >= LIST_LIMIT;

  const sortedAssets = rawAssets
    .filter(
      (asset) =>
        (filters.kind === 'all' || asset.kind === filters.kind) &&
        (filters.focus === 'all' || (asset.focus?.label ?? 'low') === filters.focus) &&
        finds(asset.value, ...asset.tags),
    )
    .sort(sortAssetsByFocus);

  const countKind = (kind: string) => rawAssets.filter((asset) => asset.kind === kind).length;
  const countFocus = (label: string) => rawAssets.filter((asset) => (asset.focus?.label ?? 'low') === label).length;

  if (error && !assets) {
    return (
      <ListPageShell title="Assets">
        <LoadError subject="your assets" error={error} onRetry={() => void refetch()} />
      </ListPageShell>
    );
  }

  return (
    <ListPageShell
      title="Assets"
      subtitle="Every host, service and endpoint your assessments have found."
    >
      {rawAssets.length > 0 ? (
        <>
          <ListMetrics
            className="mb-8"
            label="What you expose"
            items={[
              { label: 'Assets', value: isCut ? `${LIST_LIMIT}+` : rawAssets.length },
              { label: 'Critical focus', value: countFocus('critical'), severity: 'critical' },
            ]}
          />

          <QueryBar
            className="mb-8"
            aria-label="Filter assets"
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search values or tags"
            facets={
              <>
                <FacetSelect
                  aria-label="Filter by type"
                  label="All types"
                  value={filters.kind}
                  onChange={(value) => setFilter('kind', value)}
                  options={[
                    { value: 'all', label: 'All types', count: rawAssets.length },
                    { value: 'domain', label: 'Domains', count: countKind('domain') },
                    { value: 'ip', label: 'IP addresses', count: countKind('ip') },
                    { value: 'cloud_resource', label: 'Cloud resources', count: countKind('cloud_resource') },
                  ]}
                />
                <FacetSelect
                  aria-label="Filter by focus"
                  label="All focus"
                  value={filters.focus}
                  onChange={(value) => setFilter('focus', value)}
                  options={[
                    { value: 'all', label: 'All focus', count: rawAssets.length },
                    { value: 'critical', label: 'Critical', count: countFocus('critical'), swatchClass: 'bg-critical' },
                    { value: 'high', label: 'High', count: countFocus('high'), swatchClass: 'bg-high' },
                    { value: 'medium', label: 'Medium', count: countFocus('medium'), swatchClass: 'bg-medium' },
                    { value: 'low', label: 'Low', count: countFocus('low'), swatchClass: 'bg-low' },
                  ]}
                />
              </>
            }
          />
          {isCut ? (
            <ListLimitNote>Only the {LIST_LIMIT} assets seen last are listed and searched here.</ListLimitNote>
          ) : null}
        </>
      ) : null}

      {isLoading ? (
        <ListSkeleton label="Mapping your surface" />
      ) : sortedAssets.length === 0 ? (
        isNarrowed ? (
          <ListEmptyState
            variant="filtered"
            icon="search"
            title="No assets match this query"
            description={`Your filters narrow ${rawAssets.length} assets down to none.`}
            onClear={clear}
          />
        ) : (
          <ListEmptyState
            icon="assets"
            title="No assets yet"
            description="An assessment maps what this scope exposes first, and lists it here."
            action={<NextStepButton />}
          />
        )
      ) : (
        <RecordTable
          rows={sortedAssets}
          getRowKey={(asset) => asset.id}
          titleHeader="Asset"
          title={(asset) => asset.value}
          subtitle={assetContextLine}
          stripe={(asset) => asset.focus?.label}
          rowActionLabel={(asset) => `Open asset: ${asset.value}`}
          onRowClick={(asset) => navigate(paths.assetDetail(asset.id))}
          columns={[
            {
              key: 'kind',
              header: 'Type',
              width: '140px',
              render: (asset) => <AssetKindBadge kind={asset.kind} />,
              showOnMobile: true,
            },
            {
              key: 'focus',
              header: 'Focus',
              width: '150px',
              render: (asset) => <SeverityBadge severity={asset.focus?.label ?? 'low'} />,
              showOnMobile: true,
            },
            {
              key: 'first-seen',
              header: 'First seen',
              width: '150px',
              align: 'end',
              render: (asset) => (asset.firstSeenAt ? formatDay(asset.firstSeenAt) : '—'),
            },
          ]}
        />
      )}
    </ListPageShell>
  );
}
