import type { ChatProvider } from './ChatProvider';
import { createProviderByType, isProviderTypeSupported, getSupportedProviderTypes, type ProviderType } from './ProviderRegistry';
import type { ResolvedConfig } from '@/config/configTypes';
import { logger } from '@/shared/logger';
import type { ModelConfigPort } from '../../ports';
import { validateModelRequestProfile } from '@/domains/platform/models/modelRequestProfile';
import { isModelUsable, resolveModelBaseUrl } from '@/domains/platform/models/modelProviders';

const log = logger.child({ scope: 'ProviderFactory' });

/**
 * Sent to a server of the person's own that takes no key. Both SDKs refuse to start without a
 * key and would otherwise read OPENAI_API_KEY or ANTHROPIC_API_KEY from the environment, which
 * would hand the person's provider key to that server.
 */
export const KEYLESS_SERVER_API_KEY = 'no-key';

export class ProviderFactory {
  /** The provider of each deployment, and the connection it was built from. */
  private readonly built = new Map<string, { connection: string; provider: ChatProvider }>();

  constructor(
    private readonly config: ResolvedConfig,
    private readonly modelConfigPort: ModelConfigPort,
  ) {}

  /**
   * The chat provider of a model, by its configuration in the DB. It stays the same object until the
   * connection changes, so a new key or address counts from the next turn on.
   * 
   * Provider selection is entirely DB-driven via the `provider` column.
   * No hardcoded inference - the DB is the single source of truth.
   * 
   * @param modelName - Model name to use (must exist in DB)
   */
  async create(modelName: string, modelId?: string): Promise<ChatProvider> {
    const trimmedModelName = modelName?.trim();
    if (!trimmedModelName) {
      throw new Error('ProviderFactory requires a valid modelName from the database.');
    }

    const model = modelId
      ? await this.modelConfigPort.getModel(modelId)
      : await this.modelConfigPort.getByModelName(trimmedModelName);

    if (!model) {
      throw new Error(
        modelId
          ? `Model deployment "${modelId}" not found in database`
          : `Model "${trimmedModelName}" not found in database`,
      );
    }
    if (model.modelName !== trimmedModelName) {
      throw new Error(
        `Pinned model deployment "${modelId}" does not match model "${trimmedModelName}"`,
      );
    }

    // Normalize provider to uppercase for matching
    const providerType = model.provider.toUpperCase() as ProviderType;
    
    if (!isProviderTypeSupported(providerType)) {
      throw new Error(
        `Provider "${model.provider}" for model "${model.modelName}" is not supported. ` +
        `Supported providers: ${getSupportedProviderTypes().join(', ')}`
      );
    }

    // Inject model's API credentials into config
    const apiKey = typeof model.apiKey === 'string' && model.apiKey.trim().length > 0
      ? model.apiKey.trim()
      : undefined;
    if (!isModelUsable({ provider: providerType, apiBaseUrl: model.apiBaseUrl, hasKey: Boolean(apiKey) })) {
      throw new Error(`Model "${model.modelName}" is missing apiKey in database`);
    }

    const configWithApiKey: ResolvedConfig = {
      ...this.config,
      runtime: {
        ...this.config.runtime,
        // The ChatGPT plan's credential is its OAuth token set; its provider asks for a fresh token per request.
        apiKey: providerType === 'CHATGPT' ? KEYLESS_SERVER_API_KEY : apiKey ?? KEYLESS_SERVER_API_KEY,
        // Always explicit: left undefined, the SDKs would fall back to OPENAI_BASE_URL and friends.
        apiBaseUrl: resolveModelBaseUrl(providerType, model.apiBaseUrl),
      },
    };

    const requestProfile = validateModelRequestProfile(providerType, model.requestProfile ?? {});

    const deployment = modelId ?? trimmedModelName;
    const { apiKey: key, apiBaseUrl } = configWithApiKey.runtime;
    const connection = JSON.stringify([providerType, key, apiBaseUrl, requestProfile]);
    const built = this.built.get(deployment);
    if (built?.connection === connection) return built.provider;

    log.info(
      { 
        requestedModel: trimmedModelName, 
        resolvedModel: model.modelName,
        provider: providerType,
        isDefault: model.isDefault 
      },
      'Creating provider from DB config'
    );

    const provider = createProviderByType(providerType, configWithApiKey, requestProfile);
    this.built.set(deployment, { connection, provider });
    return provider;
  }
}
