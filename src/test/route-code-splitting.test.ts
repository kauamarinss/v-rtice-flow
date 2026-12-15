import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROUTES_DIR = path.resolve(process.cwd(), "src", "routes");

function collectRouteFiles(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectRouteFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      files.push(fullPath);
    }
  }

  return files.sort();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("Route code splitting guard", () => {
  it("never binds createFileRoute component directly to an exported function or const", () => {
    const routeFiles = collectRouteFiles(ROUTES_DIR);
    const violations: string[] = [];
    let checkedComponents = 0;

    for (const filePath of routeFiles) {
      const fileName = path.basename(filePath);
      if (fileName === "__root.tsx") {
        continue;
      }

      const source = readFileSync(filePath, "utf8");
      if (!source.includes("createFileRoute")) {
        continue;
      }

      const matches = source.matchAll(/\bcomponent\s*:\s*([A-Za-z_$][A-Za-z0-9_$]*)/g);
      for (const match of matches) {
        const componentName = match[1];
        if (!componentName) {
          continue;
        }
        checkedComponents += 1;

        const escapedName = escapeRegExp(componentName);
        const exportedFnRe = new RegExp(
          `^\\s*export\\s+(?:async\\s+)?function\\s+${escapedName}\\b`,
          "m",
        );
        const exportedConstRe = new RegExp(`^\\s*export\\s+const\\s+${escapedName}\\b`, "m");

        if (exportedFnRe.test(source) || exportedConstRe.test(source)) {
          const relativePath = path.relative(process.cwd(), filePath).replaceAll("\\", "/");
          violations.push(
            `${relativePath}: "component: ${componentName}" aponta para símbolo exportado; use um wrapper não exportado (ex.: function ${componentName.replace(/Page$/, "")}Route()).`,
          );
        }
      }
    }

    expect(checkedComponents).toBeGreaterThanOrEqual(21);
    expect(violations).toEqual([]);
  });
});
