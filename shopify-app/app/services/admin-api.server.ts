// Thin wrapper over the Admin GraphQL client. Services take an `AdminLike` so they can be
// called from a request (authenticate.admin) or a background job (unauthenticated.admin).

export interface AdminLike {
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<{ json: () => Promise<unknown> }>;
}

export class AdminApiError extends Error {}

export async function gql<T>(admin: AdminLike, query: string, variables?: Record<string, unknown>): Promise<T> {
  const res = await admin.graphql(query, variables ? { variables } : undefined);
  const body = (await res.json()) as { data?: T; errors?: unknown };
  if (body.errors && (!Array.isArray(body.errors) || body.errors.length)) {
    throw new AdminApiError(`graphql: ${JSON.stringify(body.errors).slice(0, 400)}`);
  }
  if (!body.data) throw new AdminApiError("graphql: empty response");
  return body.data;
}

export interface UserError {
  field?: string[] | null;
  message: string;
  code?: string | null;
}

export function userErrorMessage(errors: UserError[] | null | undefined): string | null {
  return errors && errors.length ? errors.map((e) => e.message).join("; ") : null;
}
