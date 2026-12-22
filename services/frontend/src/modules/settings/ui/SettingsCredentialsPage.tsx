import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ListEmptyState, ListSkeleton, SectionPanel } from '@null-ai/design-tokens/ui';

import SettingsLayout from './SettingsLayout';
import { useOrgPermissions } from '@/modules/permissions';
import { useScopeAccessMaterialsQuery } from '@/modules/security-ops/api';
import type { AccessMaterialKind, ScopeAccessMaterial } from '@/modules/security-ops/types';
import { AccessMaterialEditorModal } from '@/modules/scopes/ui/components/AccessMaterialEditorModal';
import { AccessMaterialList } from '@/modules/scopes/ui/components/AccessMaterialList';
import { useAppPaths } from '@shared/contexts/AppPathContext';
import { useScope } from '@shared/contexts/ScopeContext';
import { LoadError } from '@shared/ui/LoadState';

type EditorState = {
  kind: AccessMaterialKind;
  material?: ScopeAccessMaterial;
} | null;

export default function SettingsCredentialsPage() {
  const { activeScopeId, scopes, isLoading: scopesLoading } = useScope();
  const paths = useAppPaths();
  const [editorState, setEditorState] = useState<EditorState>(null);
  const canManage = useOrgPermissions().has('org.credentials.write');

  const activeScope = useMemo(
    () => scopes?.find((s) => s.id === activeScopeId) ?? null,
    [scopes, activeScopeId],
  );

  const {
    data: materials,
    isLoading: materialsLoading,
    error,
    refetch,
  } = useScopeAccessMaterialsQuery(activeScopeId ?? '');

  const visibleMaterials = materials ?? [];
  const credentialMaterials = visibleMaterials.filter((m) => m.kind === 'login_credential');
  const headerMaterials = visibleMaterials.filter((m) => m.kind !== 'login_credential');

  return (
    <SettingsLayout
      title="Credentials"
      description={
        activeScope
          ? `Test accounts and headers that assessments of ${activeScope.name} sign in with. They are stored encrypted.`
          : 'Test accounts and headers that assessments sign in with. They are stored encrypted.'
      }
    >
      {!activeScope && !scopesLoading ? (
        <ListEmptyState
          icon="scope"
          title="No scope yet"
          description="Credentials belong to a scope, so that they are only used where you allow it. Add a scope first."
          action={
            <Button asChild>
              <Link to={paths.scopesList}>Add a scope</Link>
            </Button>
          }
        />
      ) : error && !materials ? (
        <LoadError subject="your credentials" error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="space-y-6">
          <CredentialSection
            title="Sign-ins"
            description="Accounts the agent may use to test the parts behind a login. Use test accounts, not real people's."
            actionLabel="Add credential"
            materials={credentialMaterials}
            scopeId={activeScopeId ?? ''}
            isLoading={materialsLoading}
            canManage={canManage}
            onAdd={() => setEditorState({ kind: 'login_credential' })}
            onEdit={(m) => setEditorState({ kind: m.kind, material: m })}
          />

          <CredentialSection
            title="Custom headers"
            description="Sent with every request to this scope: a token, an API key, a session cookie or a firewall bypass."
            actionLabel="Add header"
            materials={headerMaterials}
            scopeId={activeScopeId ?? ''}
            isLoading={materialsLoading}
            canManage={canManage}
            onAdd={() => setEditorState({ kind: 'custom_header' })}
            onEdit={(m) => setEditorState({ kind: m.kind, material: m })}
          />
        </div>
      )}

      {activeScopeId && editorState ? (
        <AccessMaterialEditorModal
          isOpen={true}
          onClose={() => setEditorState(null)}
          scopeId={activeScopeId}
          material={editorState.material}
          kind={editorState.kind}
        />
      ) : null}
    </SettingsLayout>
  );
}

function CredentialSection({
  title,
  description,
  actionLabel,
  materials,
  scopeId,
  isLoading,
  canManage,
  onAdd,
  onEdit,
}: {
  title: string;
  description: string;
  actionLabel: string;
  materials: ScopeAccessMaterial[];
  scopeId: string;
  isLoading: boolean;
  canManage: boolean;
  onAdd: () => void;
  onEdit: (material: ScopeAccessMaterial) => void;
}) {
  // The shared panel frame — one hairline, radius 0, no glass. The section
  // icon is gone: colour and copy already say what this is, and a glyph
  // restating them is the redundancy the kit cut elsewhere.
  return (
    <SectionPanel
      title={title}
      description={description}
      flush
      actions={canManage ? <Button variant="outline" size="sm" onClick={onAdd}>{actionLabel}</Button> : undefined}
    >
      {isLoading ? (
        <ListSkeleton label="Reading your credentials" rows={2} />
      ) : (
        <AccessMaterialList
          scopeId={scopeId}
          materials={materials}
          onEdit={onEdit}
          canManage={canManage}
        />
      )}
    </SectionPanel>
  );
}
