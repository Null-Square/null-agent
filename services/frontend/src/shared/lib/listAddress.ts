/** How each list was last filtered, so that the way back from one of its rows leads to the same rows. */
const queries = new Map<string, string>();

export const rememberList = (path: string, query: string): void => {
  queries.set(path, query);
};

/** The address of a list as it was left. */
export const listAsLeft = (path: string): string => {
  const query = queries.get(path);
  return query ? `${path}?${query}` : path;
};
