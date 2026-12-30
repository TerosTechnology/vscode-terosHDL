import * as fs from "fs";
import * as path from "path";
import * as vm from "vm";
import { get_config_from_json, get_default_config } from "../../src/colibri/config/config_declaration";
import { WEB_CONFIG } from "../../src/colibri/config/config_web";

// The configuration files are generated from the YAML files, see CONTRIBUTING.md

const options = Object.entries(get_default_config()).flatMap(([section, pages]) =>
    Object.entries(pages).flatMap(([page, fields]) =>
        Object.entries(fields as Record<string, unknown>).map(
            ([field, value]) => ({ id: `${section}-${page}-${field}`, section, page, field, value }))));

const tables = options.filter((option) => WEB_CONFIG.includes(`<table class="setting-table" id="${option.id}">`));

describe("generated settings page", () => {
    it("should be the same in the HTML file and in the TypeScript file", () => {
        const html = fs.readFileSync(path.join(__dirname, "../../src/colibri/config/web_config.html"), "utf-8");
        expect(WEB_CONFIG.trim()).toBe(html.trim());
    });

    it("should have a script without syntax errors", () => {
        const scripts = [...WEB_CONFIG.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
        expect(scripts).toHaveLength(1);
        expect(() => new vm.Script(scripts[0])).not.toThrow();
    });

    it.each(options)("should have the field $id only once, with its project mark", ({ id }) => {
        expect(WEB_CONFIG.split(` id="${id}"`)).toHaveLength(2);
        expect(WEB_CONFIG.split(` id="mark_${id}"`)).toHaveLength(2);
    });

    it("should have the table of external libraries", () => {
        expect(tables.map((table) => table.id)).toEqual(["linter-vhdlls-libraries"]);
    });

    it.each(tables)("should read, write and mark the table $id", ({ id }) => {
        expect(WEB_CONFIG).toContain(`onclick="add_table_row('${id}')"`);
        expect(WEB_CONFIG).toContain(`element_value = get_table_value("${id}");`);
        expect(WEB_CONFIG).toContain(`set_table_value("${id}", config`);
        expect(WEB_CONFIG).toContain(`document.getElementById("mark_${id}").innerHTML = mark;`);
    });
});

describe("generated configuration declaration", () => {
    function load(libraries: unknown) {
        return get_config_from_json({ linter: { vhdlls: { libraries } } }).linter.vhdlls.libraries;
    }

    it("should keep the default configuration after saving and loading it", () => {
        const config = get_default_config();
        expect(get_config_from_json(JSON.parse(JSON.stringify(config)))).toEqual(config);
    });

    it("should have no external libraries by default", () => {
        expect(get_default_config().linter.vhdlls.libraries).toEqual([]);
        expect(get_config_from_json({}).linter.vhdlls.libraries).toEqual([]);
    });

    it("should load the rows of a table", () => {
        const rows = [{ name: "UNISIM", path: "/opt/unisim.vhd" }, { name: "lib", path: "/lib/**/*.vhd" }];
        expect(load(rows)).toEqual(rows);
    });

    it("should fix the wrong rows of a table", () => {
        expect(load([null, "text", { name: "lib" }, { name: 3, path: "/a.vhd", other: "x" }])).toEqual([
            { name: "lib", path: "" }, { name: "", path: "/a.vhd" }
        ]);
    });

    it.each([undefined, null, "UNISIM", { name: "UNISIM" }])("should ignore a table that is not a list: %p", (value) => {
        expect(load(value)).toEqual([]);
    });
});
