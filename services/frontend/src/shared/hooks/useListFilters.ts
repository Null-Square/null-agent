import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { rememberList } from '@shared/lib/listAddress';

/** For each filter the values it can have. The first one filters nothing. */
type Choices = Record<string, readonly string[]>;
type Values = Record<string, string>;

const SEARCH = 'q';
/** Browsers refuse to rewrite the address with every key that is pressed. */
const WRITE_DELAY_MS = 250;

const read = (params: URLSearchParams, choices: Choices): Values => {
  const values: Values = { [SEARCH]: params.get(SEARCH) ?? '' };
  for (const [name, allowed] of Object.entries(choices)) {
    values[name] = allowed.find((value) => value === params.get(name)) ?? allowed[0]!;
  }
  return values;
};

/** The address with these values in it. What filters nothing is left out. */
const write = (params: URLSearchParams, values: Values, unfiltered: Values): string => {
  const next = new URLSearchParams(params);
  for (const [name, value] of Object.entries(values)) {
    if (value === unfiltered[name]) next.delete(name);
    else next.set(name, value);
  }
  return next.toString();
};

/**
 * The search and the filters of a list, kept in its address: a reload, a link sent to somebody and
 * the way back from a row all show the same rows.
 */
export function useListFilters<const T extends Choices>(choices: T) {
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  // What was chosen, until the address says it too.
  const [chosen, setChosen] = useState<Values | null>(null);

  const unfiltered = read(new URLSearchParams(), choices);
  const inAddress = read(params, choices);
  const values = chosen ?? inAddress;
  const wanted = write(params, values, unfiltered);
  const isWritten = wanted === params.toString();

  useEffect(() => {
    if (isWritten) {
      setChosen(null);
      return undefined;
    }
    const timer = window.setTimeout(() => setParams(wanted, { replace: true }), WRITE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [isWritten, setParams, wanted]);

  useEffect(() => rememberList(pathname, wanted), [pathname, wanted]);

  const choose = (name: string, value: string) =>
    setChosen((current) => ({ ...(current ?? inAddress), [name]: value }));
  const query = values[SEARCH]!.trim().toLowerCase();

  return {
    search: values[SEARCH]!,
    setSearch: (text: string) => choose(SEARCH, text),
    filters: values as { [Name in keyof T]: T[Name][number] },
    setFilter: (name: keyof T & string, value: string) => choose(name, value),
    /** Whether one of these texts holds what is searched for. */
    finds: (...texts: Array<string | null | undefined>) =>
      query === '' || texts.some((text) => text?.toLowerCase().includes(query)),
    isNarrowed: query !== '' || Object.keys(choices).some((name) => values[name] !== unfiltered[name]),
    clear: () => setChosen(unfiltered),
  };
}
