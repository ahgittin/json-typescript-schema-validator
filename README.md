# JsonTypescriptSchemaValidator

Validates JSON/YAML files against type definitions from TypeScript code.

TypeScript is a much more concise way to define types than [JSON Schema](https://json-schema.org/).
This project provides a way to validate JSON or YAML files against types defined in TypeScript from the CLI.

Type validation can be either:

* `exact`, like a typed `const` declaration in TypeScript, ensuring no extra properties are present; or
* `super-type`, like an assignment to a reference, where extra properties are permitted

## Usage Examples

See help:

```
json-ts-validator --help
```

Validate `candidate.yaml` is exactly `MyType` as defined in `types.ts`:

```
json-ts-validator --file candidate.yaml --model types.ts --type MyType`
```

Or using short flags:

```
json-ts-validator -f candidate.yaml -m types.ts -t MyType
```

Validate that each object in `candidates.yaml` (a list) has a `type` property
_and_ the other properties in the object make it conform to the type indicated by the value of that property, using the types in `types.ts`:

```
json-ts-validator -l -f candidates.yaml -m types.ts -p type
```

Validate that every file in `candidates/` is a subtype of `Observation`,
and if the file includes a property `t`, it matches the type indicated by it,
after reading all files in or under `model/` (so that all exports are available; imports will be traversed without this):

```
json-ts-validator -f candidates/* -m 'model/**/*.ts' -st Observation -p 't?'
```

Concrete example (in this folder):

```
dist/bin/json-ts-validator --files src/__tests__/fixtures/json-schema-person/gw-*.yaml  \
  --model src/__tests__/fixtures/json-schema-person/schema.ts \
  --exact-type Person \
  --property 'type?'
```

```
❌ src/__tests__/fixtures/json-schema-person/gw-bad.yaml: [address] Type 'string' has no properties in common with type 'Address'. (checking against (Person)&{type?:string})
✅ src/__tests__/fixtures/json-schema-person/gw-good-with-type.yaml
✅ src/__tests__/fixtures/json-schema-person/gw-good.yaml

1 of 3 files failed validation
```

## Installation

### CLI

Checkout and build this project, then invoke from `dist/bin/json-ts-validator ...`.
(`npx json-ts-validator ...` can also be used.)


### JavaScript: as a package.json dependency

Add this to `package.json`:

```json
{
  "devDependencies": {
    "json-typescript-schema-validator": "*"
  }
}
```

Will give you access to: `./node_modules/.bin/json-ts-validator ...`

You can also put validation for your project into `package.json`:

```json
{
  "scripts": {
    "validate-schemas": "json-ts-validator --file 'schemas/*.yaml' --model 'src/model/*.ts' --supertype MyBaseType",
    "build": "npm run build && npm run validate-schemas && npm run test"
  }
}
```

It can also be used as a TS library:

```typescript
import { Validator } from "json-typescript-schema-validator";

const validator = new Validator("./src/model/my-schema.ts", {
  super_type: "MyBaseType",
});

// Validate a file
validator.read("data.yaml");

// Validate an object directly
validator.validate({ name: "test", value: 42 }, {
  exact_type: "MyExactType",
});
```

