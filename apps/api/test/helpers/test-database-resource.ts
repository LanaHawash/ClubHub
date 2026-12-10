type CloseResource = () => Promise<unknown>;

declare global {
  // Installed by the database test environment before the suite module loads.
  var testDatabaseResources: Map<object, CloseResource> | undefined;
}

export function trackTestDatabaseResource<T extends object>(
  resource: T,
  close: (resource: T) => Promise<unknown>,
): T {
  const resources = globalThis.testDatabaseResources;
  if (!resources)
    throw new Error('Database isolation is required to track a test resource.');
  resources.set(resource, () => close(resource));
  return resource;
}

export async function closeTestDatabaseResource(
  resource: object | undefined,
): Promise<void> {
  if (!resource) return;
  const resources = globalThis.testDatabaseResources;
  const close = resources?.get(resource);
  if (close) {
    await close();
    resources?.delete(resource);
  }
}
