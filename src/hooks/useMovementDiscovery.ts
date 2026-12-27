import { useEffect, useMemo, useState } from 'react';
import { MovementHelper } from '@/src/helpers/MovementHelper';
import {
  matchRecentLocation,
  recentMovementExamples,
  type MovementDiscoveryRequest,
  type MovementSuggestionProvider,
  type MovementSuggestions,
} from '@/src/helpers/MovementDiscovery';
import type { Category, Movement } from '@/src/types/models';
import { parseLocationValue } from '@/src/utils/locationValue';
import { useMovementLocation } from './useMovementLocation';

interface MovementDiscoveryOptions {
  sourceId: string;
  source?: Partial<Movement>;
  editingMovementId?: string;
  description: string;
  date: Date;
  movements: Movement[];
  categories: Category[];
  suggest?: MovementSuggestionProvider;
}

const NO_CATEGORIES: Category[] = [];

export function useMovementDiscovery({
  sourceId,
  source,
  editingMovementId,
  description,
  date,
  movements,
  categories,
  suggest,
}: MovementDiscoveryOptions) {
  const [manualCategory, setManualCategory] = useState<string>();
  const [inference, setInference] = useState<{
    request: MovementDiscoveryRequest;
    result: MovementSuggestions | null;
  }>();

  const input = description.trim();
  const ready = input.length >= 3 && (!editingMovementId || !!source);
  const initialCategory = source?.category ?? '';
  const initialLocation = source?.location;
  const findCategory =
    ready && (!initialCategory || source?.status?.toLowerCase() === 'unconfirmed');
  const findLocation = ready && !parseLocationValue(initialLocation).address;

  const history = useMemo(
    () =>
      movements.filter(
        (movement) =>
          movement.id !== editingMovementId && movement.status?.toLowerCase() !== 'deleted',
      ),
    [editingMovementId, movements],
  );
  const recent = useMemo(() => recentMovementExamples(history, date), [date, history]);
  const localCategory = useMemo(() => {
    if (!findCategory) return undefined;
    const name = MovementHelper.predictCategory(input, history, categories);
    return categories.find((category) => category.name.toLowerCase() === name?.toLowerCase())?.name;
  }, [categories, findCategory, history, input]);
  const localLocation = useMemo(
    () => (findLocation ? matchRecentLocation(input, recent) : null),
    [findLocation, input, recent],
  );

  const type = source?.type;
  const aiCategories =
    findCategory && !localCategory && !initialCategory ? categories : NO_CATEGORIES;
  const aiLocation =
    !!localLocation &&
    !localLocation.location &&
    !localLocation.ambiguous &&
    recent.some((movement) => !!movement.location);
  const request = useMemo<MovementDiscoveryRequest>(
    () => ({
      description: input,
      type,
      categories: aiCategories,
      recent,
      findLocation: aiLocation,
    }),
    [aiCategories, aiLocation, input, recent, type],
  );

  const result = inference?.request === request ? inference.result : null;
  const suggestedCategory = localCategory ?? result?.category;
  const suggestedLocation = localLocation?.location ?? result?.location;
  const locationField = useMovementLocation(sourceId, suggestedLocation ?? initialLocation);
  const locationCanBeSuggested = aiLocation && !locationField.hasEditedAddress;
  const categoryCanBeSuggested = aiCategories.length > 0 && manualCategory === undefined;
  const hasResult = inference?.request === request;

  useEffect(() => {
    if (!suggest || hasResult || (!categoryCanBeSuggested && !locationCanBeSuggested)) return;

    const controller = new AbortController();
    const debounce = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const result = await suggest(
          {
            ...request,
            categories: categoryCanBeSuggested ? request.categories : NO_CATEGORIES,
            findLocation: locationCanBeSuggested,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) setInference({ request, result });
      } catch {
        if (!controller.signal.aborted) setInference({ request, result: null });
      } finally {
        clearTimeout(timeout);
      }
    }, 500);

    return () => {
      clearTimeout(debounce);
      controller.abort();
    };
  }, [categoryCanBeSuggested, hasResult, locationCanBeSuggested, request, suggest]);

  return {
    category: manualCategory ?? suggestedCategory ?? initialCategory,
    onCategoryChange: setManualCategory,
    categoryAutofill:
      manualCategory === undefined && suggestedCategory !== initialCategory
        ? suggestedCategory
        : undefined,
    locationField,
    locationAutofill: locationField.hasEditedAddress ? undefined : suggestedLocation,
  };
}
