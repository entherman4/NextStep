// Only server actions can reach these integrations.
export const integrations: Record<string, { billing: 'developer' }> = {
  openai: { billing: 'developer' },
  exa: { billing: 'developer' },
  email: { billing: 'developer' },
}
