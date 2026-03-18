import { describe, test, expect } from "vitest";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { Validator, ValidationError } from "../validate.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("Validator with Person", () => {
  const personDir = join(__dirname, "fixtures", "json-schema-person");
  let personPath = join(personDir, "schema.ts");

  describe("Basic", () => {
    const personValidator = new Validator(personPath, {exact_type: "Person"});

    test("valid person passes", () => {
      expect(() => personValidator.validateFile(join(personDir, "gw-good.yaml"))).not.toThrow();
    });

    test("invalid person fails", () => {
      expect(() => personValidator.validateFile(join(personDir, "gw-bad.yaml"))).toThrow(ValidationError);
    });
  });

  describe("Declared type required", () => {
    const personValidatorWithRequiredDeclaredType = new Validator(personPath, {declared_type_property: 'type'});

    test("valid person with declared type passes", () => {
      expect(() => personValidatorWithRequiredDeclaredType.validateFile(join(personDir, "gw-good.yaml"), {
        mutateObjectFromFile: x => x.type = 'Person'
      })).not.toThrow();
    });

    test("invalid person with declared type fails", () => {
      expect(() => personValidatorWithRequiredDeclaredType.validateFile(join(personDir, "gw-bad.yaml"), {
        mutateObjectFromFile: x => x.type = 'Person'
      })).toThrow(ValidationError);
    });

    test("missing declared type fails when required", () => {
      expect(() => personValidatorWithRequiredDeclaredType.validateFile(join(personDir, "gw-good.yaml"))).toThrow()
    });
  });

  describe("Declared type optional", () => {
    const personValidatorWithOptionalDeclaredType = new Validator(personPath, {declared_type_property: 'type?'});

    test("invalid person with optional declared type fails", () => {
      expect(() => personValidatorWithOptionalDeclaredType.validateFile(join(personDir, "gw-bad.yaml"), {
        mutateObjectFromFile: x => x.type = 'Person'
      })).toThrow(ValidationError);
    });

    test("valid person without declared type passes", () => {
      expect(() => personValidatorWithOptionalDeclaredType.validateFile(join(personDir, "gw-good.yaml"), {super_type: 'Person'})).not.toThrow();
    });
  });

})

describe("Validator with CfnResourceProviderSchema", () => {
  const fixturesDir = join(__dirname, "fixtures", "cfn-schema");
  const schemaPath = join(fixturesDir, "cfn-schema.ts");

  const validator = new Validator(schemaPath, { super_type: "CfnResourceProviderSchema" });

  test("valid CFN schema passes validation", () => {
    const file = join(fixturesDir, "uluru-aws-emr-cluster.json");
    expect(() => validator.validateFile(file)).not.toThrow();
  });

  test("invalid CFN schema fails validation", () => {
    const file = join(fixturesDir, "uluru-bad-aws-emr-cluster.json");
    expect(() => validator.validateFile(file)).toThrow(ValidationError);
  });

  test("validate object directly", () => {
    expect(() => validator.validate({
      typeName: "AWS::Test::Resource",
      description: "test",
      additionalProperties: false,
      properties: {},
      primaryIdentifier: ["/properties/Id"],
    })).not.toThrow();
  });

  test("validate object with missing required field fails", () => {
    expect(() => validator.validate({
      description: "missing typeName",
      additionalProperties: false,
      properties: {},
      primaryIdentifier: ["/properties/Id"],
    })).toThrow(ValidationError);
  });

  test("exact_type rejects extra properties", () => {
    expect(() => validator.validate({
      typeName: "AWS::Test::Resource",
      description: "test",
      additionalProperties: false,
      properties: {},
      primaryIdentifier: ["/properties/Id"],
      bogusField: true,
    }, { exact_type: "CfnResourceProviderSchema", declared_type_property: 'type?' })).toThrow(ValidationError);
  });
});
