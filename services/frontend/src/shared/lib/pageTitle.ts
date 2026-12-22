const PRODUCT_NAME = 'Null AI';

/** "Risks · Null AI": the page first, because a narrow tab only shows the start. */
export const formatPageTitle = (title?: string | null): string => {
  const name = title?.trim();
  return name ? `${name} · ${PRODUCT_NAME}` : PRODUCT_NAME;
};
