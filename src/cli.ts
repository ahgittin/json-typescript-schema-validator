#!/usr/bin/env node

import * as fs from "fs";
import * as path from "path";
import { glob } from "glob";
import { Validator, ValidationError } from "./validate.js";

interface CliArgs {
  files: string[];
  model: string[];
  super_type?: string;
  exact_type?: string;
  super_type_property?: string;
  exact_type_property?: string;
  flatten?: boolean;
  quiet?: boolean;
  quiet_on_success?: boolean;
}

export function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { files: [], model: [] };
  let i = 0;
  function readArgs(min_count = 1, max_count = -1): string[] {
    const flag = argv[i];
    const result: string[] = [];
    while (i+1 < argv.length && !argv[i+1].startsWith("-")) {
      result.push(argv[++i]);
    }
    if (result.length < min_count) {
      if (min_count == 1) throw `An argument is required for ${flag}`;
      else if (max_count == min_count) throw `Exactly ${min_count} arguments are required for ${flag}`;
      else if (max_count == -1) throw `At least ${min_count} arguments are required for ${flag}`;
      else throw `At least ${min_count} arguments (and at most ${max_count}) are required for ${flag}`;
    } else if (max_count>=0 && result.length > max_count) {
      // max_count != min_count, so can assume  result.length > max_count > min_count
      if (max_count == 0) throw `No arguments are allowed for ${flag}`;
      else if (max_count == 1) throw `At most one optional argument is allowed for ${flag}`;
      else throw `At most ${max_count} arguments are allowed for ${flag}`;
    }
    return result;
  }
  while (i < argv.length) {
    switch (argv[i]) {
      case "-q":
      case "--quiet":
        args.quiet = true;
        break;
      case "-qs":
      case "--quiet-success":
      case "--quiet-on-success":
        args.quiet_on_success = true;
        break;
      case "-l":
      case "--flatten":
      case "--flatten-list":
      case "--flatten-lists":
      case "--flattenlist":
      case "--flattenlists":
      case "--list":
      case "--lists":
        args.flatten = true;
        break;
      case "-f":
      case "--file":
      case "--files":
        args.files.push(...readArgs());
        break;
      case "-m":
      case "--model":
        args.model.push(...readArgs());
        break;
      case "-t":
      case "--type":
      case "--exact":
      case "--exacttype":
      case "--exact-type":
        args.exact_type = readArgs(1, 1)[0];
        break;
      case "-st":
      case "--super":
      case "--supertype":
      case "--super-type":
        args.super_type = readArgs(1, 1)[0];
        break;
      case "-p":
      case "--property":
      case "--exact-property":
      case "--exact-type-property":
      case "--type-property":
      case "--declared-type-property":
        if (args.super_type_property) throw `Cannot specify super and exact type property (${argv[i]})`;
        if (args.exact_type_property) throw `Cannot specify exact type property multiple times (${argv[i]})`;
        args.exact_type_property = readArgs(1, 1)[0];
        break;
      case "-sp":
      case "--super-property":
      case "--super-type-property":
        if (args.exact_type_property) throw `Cannot specify exact and super type property (${argv[i]})`;
        if (args.super_type_property) throw `Cannot specify super type property multiple times (${argv[i]})`;
        args.super_type_property = readArgs(1, 1)[0];
        break;
      case "-h":
      case "--help":
        show_help();
        process.exit(0);
        break;
      default:
        throw `Unknown argument: ${argv[i]}`;
    }
    i++;
  }
  return args;
}

function show_help() {
  console.log(`Usage: json-ts-validator [options]

Validates JSON/YAML files against type definitions from TypeScript code.
Returns non-zero exit code if any of the files do not pass type validation.

Context (both required, multiple arguments accepted):
  -f, --file <path...>          JSON/YAML files containing objects to validate; dirs treated as **/*.{yaml,json}
  -m, --model <path...>         TypeScript files defining the types; dirs treated as **/*.ts

Type requirement to validate (at least one required):
  -t, --exact-type <type>       Type to require exactly (no extra properties)
  -st, --super-type <type>      Type to require as a supertype (extra properties allowed)
  -p, --property <name>         Take the type to require (exactly) from the property name indicated;
                                a question mark ('?') at the end means the property optional, used if present
  -sp, --super-property <name>  As -p but requiring the type taken from the property name as a super-type

Other:
  -l, --flatten-lists           Where lists are supplied in the files, flatten them then type check each entry
  -h, --help                    Show this help message
  -q, --quiet                   Return the exit code without showing results, apart from configuration errors 
  -qs, --quiet-on-success       Be quiet on success, but do report any validation failures`);
}

function resolveGlobs(patterns: string[]): string[] {
  return [...new Set(patterns.flatMap(p =>
    p.includes("*") ? glob.sync(p) : [p]
  ))];
}

async function main() {
  let args: CliArgs|undefined;
  let modelFiles: string[] = [];
  let dataFiles: string[] = [];
  try {
    args = parseArgs(process.argv.slice(2));
    if (args.model.length === 0) throw '--model is required';
    if (args.files.length === 0) throw '--files is required';
    if (!args.super_type && !args.exact_type && !args.super_type_property && !args.exact_type_property) throw 'A type requirement is required (this tool is pointless otherwise)';

    modelFiles = resolveGlobs(args.model);
    if (modelFiles.length === 0) throw `Model file globs do not match any files: ${args.model.join(' ')}`;
    dataFiles = resolveGlobs(args.files);
    if (dataFiles.length === 0) throw `File globs to check do not match any files: ${args.files.join(' ')}`;

  } catch (e) {
    console.error("ERROR: ", e);
    console.error("        Re-run with --help to show usage information.");
    process.exit(2);
  }

  let validator: Validator;
  try {
    validator = new Validator(modelFiles, {
      super_type: args.super_type,
      exact_type: args.exact_type,
      declared_type_property: args.exact_type_property ?? args.super_type_property,
      declared_type_allowed_as_supertype: !!args.super_type_property,
      do_not_flatten_lists: !args.flatten,
    });
  } catch (e) {
    console.error("ERROR: ", (e instanceof ValidationError ? e.message : e));
    process.exit(4);
  }

  let failures = 0;
  for (const file of dataFiles) {
    try {
      const result = validator.validateFile(file);
      if (!args.quiet && !args.quiet_on_success) console.log(`✅ ${file}${Array.isArray(result) ? ` (${result.length})` : ''}`);
    } catch (e) {
      failures++;
      if (!args.quiet) console.error(`❌ ${file}: ${e instanceof Error ? e.message : e}`);
    }
  }

  if (failures > 0) {
    if (!args.quiet) console.error(`\n${failures} of ${dataFiles.length} file${dataFiles.length>1 ? 's' : ''} failed validation`);
    process.exit(1);
  }
  if (!args.quiet && !args.quiet_on_success) console.log(`\n${dataFiles.length} file${dataFiles.length>1 ? 's' : ''} passed validation`);
}

export { type CliArgs };

const __run_url = import.meta.url;
const __argv1 = process.argv[1];
if (__argv1) {
  const scriptPath = fs.realpathSync(__argv1);
  const moduleUrl = new URL(__run_url);
  if (moduleUrl.pathname === scriptPath) {
    main();
  }
}
