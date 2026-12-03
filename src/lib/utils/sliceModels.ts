/**
 * Slice models (generated model.json, active plan) for the Design Studio — loaded lazily,
 * one chunk per slice, only when the panel needs them (no cost for normal visitors).
 */

/** Field types the Design Studio can edit (design settings, no content) */
export const DESIGN_FIELD_TYPES = ['Color', 'Boolean', 'Select', 'Number'] as const;
export type DesignFieldType = (typeof DESIGN_FIELD_TYPES)[number];

export type DesignField = {
	key: string;
	type: DesignFieldType;
	label: string;
	options?: string[];
	defaultValue?: unknown;
	placeholder?: string;
};

type ModelField = {
	type: string;
	config?: {
		label?: string;
		options?: string[];
		default_value?: unknown;
		placeholder?: string;
	};
};
type SliceModel = {
	id: string;
	name?: string;
	variations: { id: string; name?: string; primary?: Record<string, ModelField> }[];
};

const loaders = import.meta.glob<SliceModel>('/src/lib/slices/*/model.json', { import: 'default' });
let cache: Promise<Map<string, SliceModel>> | null = null;

function allModels(): Promise<Map<string, SliceModel>> {
	cache ??= Promise.all(Object.values(loaders).map((load) => load().catch(() => null))).then(
		(models) =>
			new Map(models.filter((m): m is SliceModel => !!m?.id).map((m) => [m.id, m] as const))
	);
	return cache;
}

/** Editable design fields of a slice variation, in model order */
export async function designFields(sliceType: string, variation: string): Promise<DesignField[]> {
	const model = (await allModels()).get(sliceType);
	const primary =
		model?.variations.find((v) => v.id === variation)?.primary ??
		model?.variations[0]?.primary ??
		{};
	return Object.entries(primary)
		.filter(([, f]) => (DESIGN_FIELD_TYPES as readonly string[]).includes(f.type))
		.map(([key, f]) => ({
			key,
			type: f.type as DesignFieldType,
			label: f.config?.label || key,
			options: f.config?.options,
			defaultValue: f.config?.default_value,
			placeholder: f.config?.placeholder
		}));
}

/** Readable name of a slice type (model name, e.g. «TextAndCta» → «Text And Cta») */
export async function sliceLabel(sliceType: string): Promise<string> {
	const name = (await allModels()).get(sliceType)?.name ?? sliceType;
	return name
		.replace(/_/g, ' ')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/\b\w/g, (c) => c.toUpperCase());
}
