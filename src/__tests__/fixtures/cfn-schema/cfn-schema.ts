/**
 * TypeScript type definition for a CloudFormation Resource Provider Definition Schema.
 * Derived from provider.definition.schema.v1.json.
 */

/** JSON pointer string, e.g. "/properties/Arn" */
type JsonPointer = string;

export type HandlerSchema = {
  properties: Record<string, unknown>;
  required?: string[];
  allOf?: unknown[];
  anyOf?: unknown[];
  oneOf?: unknown[];
}

export type HandlerDefinition = {
  permissions: string[];
  timeoutInMinutes?: number;
}

export type HandlerDefinitionWithSchemaOverride = HandlerDefinition & {
  handlerSchema?: HandlerSchema;
}

export type ReplacementStrategy = 'create_then_delete' | 'delete_then_create';

export type ResourceLink = {
  $comment?: string;
  templateUri: string;
  mappings: Record<string, string>;
}

export type Tagging = {
  taggable: boolean;
  tagOnCreate?: boolean;
  tagUpdatable?: boolean;
  cloudFormationSystemTags?: boolean;
  tagProperty?: string;
  permissions?: string[];
}

export type CfnResourceProviderSchema = {
  $schema?: string;
  $id?: string;
  $comment?: string;

  type?: 'RESOURCE';
  typeName: string;
  title?: string;
  description: string;
  sourceUrl?: string;
  documentationUrl?: string;

  /** @deprecated Use `tagging` instead. */
  taggable?: boolean;
  tagging?: Tagging;

  replacementStrategy?: ReplacementStrategy;
  additionalProperties: boolean;
  properties: Record<string, unknown>;
  definitions?: Record<string, unknown>;

  handlers?: {
    create?: HandlerDefinition;
    read?: HandlerDefinition;
    update?: HandlerDefinition;
    delete?: HandlerDefinition;
    list?: HandlerDefinitionWithSchemaOverride;
  };

  remote?: Record<string, unknown>;

  readOnlyProperties?: JsonPointer[];
  writeOnlyProperties?: JsonPointer[];
  conditionalCreateOnlyProperties?: JsonPointer[];
  nonPublicProperties?: JsonPointer[];
  nonPublicDefinitions?: JsonPointer[];
  createOnlyProperties?: JsonPointer[];
  deprecatedProperties?: JsonPointer[];

  primaryIdentifier: JsonPointer[];
  additionalIdentifiers?: JsonPointer[][];

  required?: string[];
  allOf?: unknown[];
  anyOf?: unknown[];
  oneOf?: unknown[];

  resourceLink?: ResourceLink;
  propertyTransform?: Record<string, string>;
  typeConfiguration?: unknown;
}
