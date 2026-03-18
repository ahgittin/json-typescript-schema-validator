import { describe, test, expect } from "vitest";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { parseArgs } from "../cli.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const cli = join(__dirname, "..", "..", "dist", "cli.js");
const personDir = join(__dirname, "fixtures", "json-schema-person");
const cfnDir = join(__dirname, "fixtures", "cfn-schema");

function run(...args: string[]): { stdout: string; status: number } {
  try {
    const stdout = execFileSync("node", [cli, ...args], { encoding: "utf8" });
    return { stdout, status: 0 };
  } catch (e: any) {
    return { stdout: (e.stderr ?? "") + (e.stdout ?? ""), status: e.status ?? 1 };
  }
}

describe("parseArgs", () => {
  test("parses short flags", () => {
    const args = parseArgs(["-f", "a.yaml", "-m", "schema.ts", "-t", "Foo", "-st", "Bar"]);
    expect(args.files).toEqual(["a.yaml"]);
    expect(args.model).toEqual(["schema.ts"]);
    expect(args.exact_type).toBe("Foo");
    expect(args.super_type).toBe("Bar");
  });

  test("parses long flags", () => {
    const args = parseArgs(["--file", "a.yaml", "b.json", "--model", "s.ts", "--exacttype", "X", "--supertype", "Y"]);
    expect(args.files).toEqual(["a.yaml", "b.json"]);
    expect(args.model).toEqual(["s.ts"]);
    expect(args.exact_type).toBe("X");
    expect(args.super_type).toBe("Y");
  });

  test("parses --property", () => {
    const args = parseArgs(["-f", "a.yaml", "-m", "s.ts", "-p", "type"]);
    expect(args.exact_type_property).toBe("type");
  });

  test("parses --super-property", () => {
    const args = parseArgs(["-f", "a.yaml", "-m", "s.ts", "-sp", "kind"]);
    expect(args.super_type_property).toBe("kind");
  });

  test("rejects both -p and -sp", () => {
    expect(() => parseArgs(["-f", "a.yaml", "-m", "s.ts", "-p", "type", "-sp", "kind"])).toThrow();
  });

  test("rejects unknown flag", () => {
    expect(() => parseArgs(["--bogus"])).toThrow(/Unknown argument/);
  });

  test("rejects missing argument for flag", () => {
    expect(() => parseArgs(["-e"])).toThrow();
  });
});

describe("CLI end-to-end: Person schema", () => {
  test("valid yaml passes with --exacttype", () => {
    const r = run("-f", join(personDir, "gw-good.yaml"), "-m", join(personDir, "schema.ts"), "-t", "Person");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("passed validation");
  });

  test("invalid yaml fails with --exacttype", () => {
    const r = run("-f", join(personDir, "gw-bad.yaml"), "-m", join(personDir, "schema.ts"), "-t", "Person");
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("failed validation");
  });

  test("valid yaml passes with --supertype", () => {
    const r = run("--file", join(personDir, "gw-good.yaml"), "--model", join(personDir, "schema.ts"), "--supertype", "Person");
    expect(r.status).toBe(0);
  });
});

describe("CLI end-to-end: CFN schema", () => {
  test("valid json passes", () => {
    const r = run("-f", join(cfnDir, "uluru-aws-emr-cluster.json"), "-m", join(cfnDir, "cfn-schema.ts"), "-st", "CfnResourceProviderSchema");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("passed validation");
  });

  test("invalid json fails", () => {
    const r = run("-f", join(cfnDir, "uluru-bad-aws-emr-cluster.json"), "-m", join(cfnDir, "cfn-schema.ts"), "-st", "CfnResourceProviderSchema");
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("failed validation");
  });
});

describe("CLI error handling", () => {
  test("missing --model exits 2", () => {
    const r = run("-f", "some.yaml");
    expect(r.status).toBe(2);
  });

  test("missing --file exits 2", () => {
    const r = run("-m", "some.ts");
    expect(r.status).toBe(2);
  });

  test("--help exits 0", () => {
    const r = run("--help");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Usage:");
  });
});
