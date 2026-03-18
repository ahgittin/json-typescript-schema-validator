import * as ts from "typescript";
import * as path from "path";
import * as fs from "fs";
import * as yaml from "yaml";

const VIRTUAL_FILE = "/__validate__.ts";

const compilerOptions: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
};

export interface ValidationFinding {
  message: string;
  property?: string | undefined;
  expectedType?: string | undefined;
}

export class ValidationError extends Error {
  public readonly findings: ValidationFinding[];

  constructor(
    public readonly diagnostics: ts.Diagnostic[],
    private readonly typesByCheck: Map<number, string>,
    private readonly virtualSource: string
  ) {
    const findings = diagnostics.map(d => ValidationError.extractFinding(d, typesByCheck, virtualSource));
    const types = new Set(findings.filter(f => f.expectedType).map(f => f.expectedType));
    super(
      (findings.length > 1 ? `${findings.length} validations failed${types.size == 1 ? ` matching ${[...types][0]}` : ''}:\n` : '') +
      findings.map(f => {
        let msg = f.message;
        if (f.property) msg = `[${f.property}] ${msg}`;
        if (f.expectedType && (types.size != 1 || findings.length <= 1)) msg += ` (checking against ${f.expectedType})`;
        return msg;
      }).join("\n"),
    );
    this.name = "ValidationError";
    this.findings = findings;
  }

  private static extractFinding(
    d: ts.Diagnostic,
    typesByCheck: Map<number, string>,
    virtualSource: string,
  ): ValidationFinding {
    const message = ts.flattenDiagnosticMessageText(d.messageText, "\n");
    let property: string | undefined;
    let expectedType: string | undefined;

    if (d.start != null) {
      const atStart = virtualSource.slice(d.start).match(/^"([^"]+)"\s*:/);
      if (atStart) {
        property = atStart[1];
      } else {
        const before = virtualSource.slice(0, d.start);
        const keyMatch = [...before.matchAll(/"([^"]+)"\s*:/g)].pop();
        if (keyMatch) property = keyMatch[1];
      }
    }

    if (d.start != null) {
      const prefix = virtualSource.slice(0, d.start);
      const checkMatch = [...prefix.matchAll(/__check_(\d+)__/g)].pop();
      if (checkMatch) {
        const idx = parseInt(checkMatch[1]!, 10);
        expectedType = typesByCheck.get(idx);
        // strip the declared type we added
        const l = expectedType?.indexOf(') /*declared_type_property*/');
        if (l) expectedType = expectedType?.substring(1, l);
      }
    }

    if (!expectedType) {
      const typeMatch = message.match(/not assignable to type\s+['"]([^'"]+)['"]/)
        ?? message.match(/does not exist in type\s+['"]([^'"]+)['"]/i);
      if (typeMatch) expectedType = typeMatch[1];
    }

    return { message, property, expectedType };
  }
}

export type ValidationOptions = {
  /** a type declaration string which the object read must assignment-match (i.e. as a subtype, it may have other properties) */
  super_type?: string,
  /** a type declaration string which the object read must definition-match (i.e. exactly that type, no other properties) */
  exact_type?: string,
  /** optional property on object which declares the type the object should be;
   * if supplied, may end with '?' to indicate it is optional */
  declared_type_property?: string,
  declared_type_allowed_as_supertype?: boolean,
  do_not_flatten_lists?: boolean,
}

function findTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findTsFiles(full));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) {
      results.push(full);
    }
  }
  return results;
}

export class Validator {
  private readonly service: ts.LanguageService;
  private virtualSource = "";
  private virtualVersion = 0;
  private readonly entryImports: string[];
  private readonly entryFiles: string[];
  private exportsByFile?: Map<string, Set<string>>;

  constructor(entryFileOrFiles: string | string[], public validationOptions?: ValidationOptions) {
    this.entryFiles = Array.isArray(entryFileOrFiles) ? entryFileOrFiles : [entryFileOrFiles];
    if (this.entryFiles.length === 0) throw new Error("At least one model file is required");

    // const resolved = this.entryFiles.map(f => path.resolve(f));
    // this.entryFiles = resolved;
    this.entryImports = this.entryFiles.map(f => JSON.stringify(f.replace(/\.ts$/, ".js")));
    const options = { ...compilerOptions };
    const rootFiles = this.entryFiles.map(f => path.resolve(f));

    const host: ts.LanguageServiceHost = {
      getScriptFileNames: () => [VIRTUAL_FILE, ...rootFiles],
      getScriptVersion: (fileName) =>
        fileName === VIRTUAL_FILE ? String(this.virtualVersion) : "1",
      getScriptSnapshot: (fileName) => {
        if (fileName === VIRTUAL_FILE) return ts.ScriptSnapshot.fromString(this.virtualSource);
        try { return ts.ScriptSnapshot.fromString(fs.readFileSync(fileName, "utf8")); }
        catch { return undefined; }
      },
      getCurrentDirectory: () => path.resolve('.'),
      getCompilationSettings: () => options,
      getDefaultLibFileName: ts.getDefaultLibFilePath,
      fileExists: (fileName) =>
        fileName === VIRTUAL_FILE || ts.sys.fileExists(fileName),
      readFile: (fileName) => {
        if (fileName === VIRTUAL_FILE) return this.virtualSource;
        return ts.sys.readFile(fileName);
      },
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    };

    this.service = ts.createLanguageService(host, ts.createDocumentRegistry());

    this.virtualSource = "export {};\n";
    this.virtualVersion++;
    this.service.getSemanticDiagnostics(VIRTUAL_FILE);

    // pre-validate, fail creation if validator is configured with unsupported types
    this.validate(undefined);
  }

  validate<T = unknown>(obj: T, optionsOverride?: ValidationOptions): T {
    const types: { type: string, allow_supertype: boolean }[] = [];
    const options = { ...(this.validationOptions ?? {}), ...(optionsOverride ?? {}) }

    if (Array.isArray(obj)) {
      if (!options?.do_not_flatten_lists) {
        const errors: Error[] = [];
        const result = obj.map((o, i) => {
          try {
            return this.validate(o);
          } catch (e) {
            errors.push(new Error(`List entry ${i} is not valid: ${e}`, { cause: e }));
          }
        }) as T;
        if (errors.length) {
          if (errors.length == 1) throw errors[0];
          throw new Error(`${errors.length} of ${obj.length} item${obj.length!=1?'s':''} in list had errors\n${errors.map(x => `${x}`).join('\n')}`, { cause: errors });
        }
        return result;
      }
    }

    let declared_type_property = options?.declared_type_property?.trim();
    const declared_type_optional = declared_type_property?.endsWith('?');
    if (obj!=undefined && declared_type_property) {
      if (declared_type_optional) declared_type_property = declared_type_property.substring(0, declared_type_property.length - 1).trim();
      const declared_type = (obj as any)[declared_type_property];
      if (declared_type) {
        types.push({type: declared_type, allow_supertype: !!options?.declared_type_allowed_as_supertype});
      } else if (!declared_type_optional) {
        if (Array.isArray(obj)) throw 'Lists will not contain a declared type property (use -l to flatten and apply to objects in lists)';
        else throw ((!obj || typeof obj != 'object') ? `${typeof obj} (${JSON.stringify(obj)})` : 'Object')
          + ` does not contain property '${declared_type_property}' required to declare its type`
          // + `; props are ${Object.keys(obj!).join(', ')
          + ` (append '?' to the type to make it optional)`
      }
    }

    if (options?.exact_type) types.push({ type: options.exact_type, allow_supertype: false });
    if (options?.super_type) types.push({ type: options.super_type, allow_supertype: true });

    const import_types = [...new Set(
      types.map(t => t.type)
        .flatMap(t =>
          (t.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) ?? [])
            .filter(id => {
              const idx = t.indexOf(id);
              // any word that isn't preceded by . is a type, eg Foo<Bar|Baz.Sub> should import Foo, Bar, Baz
              return idx === 0 || t[idx - 1] !== '.';
            }))
    )];
    const imports = this.buildImports(import_types);

    const typesByCheck = new Map<number, string>();
    if (declared_type_property) types.forEach(t => t.type = `(${t.type}) /*declared_type_property*/&{${declared_type_property}${declared_type_optional ? '?' : ''}:string}`);

    this.virtualSource = imports;

    if (obj!=undefined) {
      const json = JSON.stringify(obj, null, 2);
      const checks = types
        .map((t, i) => {
          typesByCheck.set(i, t.type);
          return `const __check_${i}__: (${t.type})${t.allow_supertype ? ' & Record<string,any>' : ''} = ${json};`;
        })
        .join("\n");

      this.virtualSource += '\n' + checks;
    }

    this.virtualVersion++;

    const diagnostics = [
      ...this.service.getSyntacticDiagnostics(VIRTUAL_FILE),
      ...this.service.getSemanticDiagnostics(VIRTUAL_FILE),
    ];

    if (diagnostics.length > 0) {
      throw new ValidationError(diagnostics, typesByCheck, this.virtualSource);
    }

    return obj as T;
  }

  private getExportsByFile(): Map<string, Set<string>> {
    if (this.exportsByFile) return this.exportsByFile;
    this.exportsByFile = new Map();
    const program = this.service.getProgram()!;
    const checker = program.getTypeChecker();
    for (const filePath of this.entryFiles) {
      const sourceFile = program.getSourceFile(path.resolve(filePath));
      const names = new Set<string>();
      if (sourceFile) {
        const symbol = checker.getSymbolAtLocation(sourceFile);
        if (symbol) {
          for (const exp of checker.getExportsOfModule(symbol)) {
            names.add(exp.name);
          }
        }
      }
      this.exportsByFile.set(filePath, names);
    }
    return this.exportsByFile;
  }

  private buildImports(importTypes: string[]): string {
    if (importTypes.length === 0) return '';
    const exportsByFile = this.getExportsByFile();
    const lines: string[] = [];
    for (const typeName of importTypes) {
      const sources = this.entryFiles.filter(f => exportsByFile.get(f)?.has(typeName));
      if (sources.length === 0) throw `Type '${typeName}' is not exported from any model file`;
      if (sources.length > 1) throw `Type '${typeName}' is exported from multiple model files: ${sources.join(', ')}`;
    }
    for (const filePath of this.entryFiles) {
      const available = exportsByFile.get(filePath)!;
      const needed = importTypes.filter(t => available.has(t));
      if (needed.length > 0) lines.push(`import type { ${needed.join(", ")} } from ${JSON.stringify(path.resolve(filePath).replace(/\.ts$/, ""))};`);
    }
    return lines.join("\n");
  }

  validateFile<T = unknown>(file: string, options?: ValidationOptions & {
      transformFileContents?: ((contents: string)=>string),
      mutateObjectFromFile?: ((contents: any)=>void),
  }): T {
    let content = fs.readFileSync(file, "utf8");
    content = (options?.transformFileContents ?? (x=>x))(content);
    let obj = file.endsWith(".json")
      ? JSON.parse(content)
      : yaml.parse(content);
    options?.mutateObjectFromFile?.(obj);
    return this.validate<T>(obj, options);
  }
}
