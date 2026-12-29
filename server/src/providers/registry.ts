import type { ProviderId } from '../types.js';
import type { ClaimProvider } from './types.js';

export class ProviderRegistry {
  private readonly providers = new Map<ProviderId, ClaimProvider>();

  register(provider: ClaimProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: ProviderId): ClaimProvider | undefined {
    return this.providers.get(id);
  }

  list(): ClaimProvider[] {
    return Array.from(this.providers.values());
  }
}
