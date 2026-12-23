/**
 * The API execution resolver — the only one production registers (I13).
 *
 * An execution is kept for as long as its provider stays the same object, because a new one would change
 * request identity and cache lineage. The provider factory gives another object once the person changed the
 * model's connection, and then the next turn runs on it.
 *
 * `unavailableReason` is the interesting member. It answers the availability question that
 * `SessionService` and `ModelRuntime` each used to answer inline by reading `model.apiKey` — with
 * the same rule, so the API path keeps its exact behaviour and its exact user-visible error text.
 * What changes is only *who is asked*, which is what lets a runtime holding no API key answer
 * honestly instead of being rejected by a test that was never about it.
 */

import type { ModelConfig } from '../../ports/ModelConfigPort';
import type {
  ExecutionAccountingPolicy,
  ModelExecutionDescriptor,
  ModelExecutionResolverPort,
  ModelUnavailableReason,
  ResolvedModelExecution,
} from '../../ports/modelExecution';
import { API_FAULT_DOMAIN } from '../../ports/modelExecution';
import { apiUnavailableReason } from '../../domain/runtime/ExecutionRuntimeRegistry';
import type { ProviderFactoryPort } from '../../ports/orchestration';
import { ModelStream } from '../../application/orchestration/streaming/ModelStream';

const API_ACCOUNTING: ExecutionAccountingPolicy = {
  accountingMode: 'platform',
  consumesPlatformCredits: true,
  requiresPlatformCreditAdmission: true,
};

export class ApiModelExecutionResolver implements ModelExecutionResolverPort {
  readonly backend = 'api' as const;

  private readonly executions = new Map<string, ResolvedModelExecution>();

  constructor(private readonly providerFactory: ProviderFactoryPort) {}

  async resolve(modelName: string, modelId?: string): Promise<ResolvedModelExecution> {
    const name = modelName.trim();
    const deployment = modelId ?? name;
    const provider = await this.providerFactory.create(name, modelId);
    const last = this.executions.get(deployment);
    if (last?.promptProfile === provider) return last;

    const execution = new ModelStream({ provider });
    execution.setModelName(name);
    const descriptor: ModelExecutionDescriptor = {
      providerIdentity: provider.name,
      executionBackend: 'api',
      authMode: 'platform-api-key',
      accountingMode: 'platform',
      faultDomain: API_FAULT_DOMAIN,
    };
    const resolved = { promptProfile: provider, execution, descriptor, accounting: API_ACCOUNTING };
    this.executions.set(deployment, resolved);
    return resolved;
  }

  unavailableReason(model: ModelConfig | null | undefined): ModelUnavailableReason | null {
    return apiUnavailableReason(model);
  }

  accountingPolicy(): ExecutionAccountingPolicy {
    return API_ACCOUNTING;
  }
}
