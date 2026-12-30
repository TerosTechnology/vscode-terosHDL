// Test cases for the unordered list feature
import { convert_unordered_lists_to_markdown, normalize_description } from "../../src/colibri/documenter/utils";
import * as os from "os";
import { Documenter } from "../../src/colibri/documenter/documenter";
import { doc_output_type } from "../../src/colibri/documenter/common";
import { LANGUAGE } from "../../src/colibri/common/general";
import { t_documenter_options } from "../../src/colibri/config/auxiliar_config";
import * as cfg from "../../src/colibri/config/config_declaration";

describe('Unordered List Conversion Tests', () => {
    
    test('Basic asterisk list conversion', () => {
        const input = `This is a description with a list:
* First item
* Second item
* Third item
End of description.`;
        
        const expected = `This is a description with a list:

* First item
* Second item
* Third item

End of description.`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('Basic dash list conversion', () => {
        const input = `Configuration options:
- Option A
- Option B
- Option C`;
        
        const expected = `Configuration options:

* Option A
* Option B
* Option C`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('Mixed list markers should work', () => {
        const input = `Mixed list:
* Item with asterisk
- Item with dash
* Another asterisk item`;
        
        const expected = `Mixed list:

* Item with asterisk
* Item with dash
* Another asterisk item`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('Single item should not be converted to list', () => {
        const input = `Single item:
* Only one item
Regular text continues.`;
        
        const expected = `Single item:
* Only one item
Regular text continues.`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('Multi-line list items', () => {
        const input = `Complex list:
* First item with continuation
  on the next line
* Second item also spans
  multiple lines
* Third item`;
        
        const expected = `Complex list:

* First item with continuation on the next line
* Second item also spans multiple lines
* Third item`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('Empty lines should terminate list', () => {
        const input = `List with break:
* First item
* Second item

* This starts a new list
* Fourth item`;
        
        const expected = `List with break:

* First item
* Second item


* This starts a new list
* Fourth item`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('No conversion for non-list content', () => {
        const input = `Regular description without lists.
This is just normal text.
No special formatting here.`;
        
        const expected = `Regular description without lists.
This is just normal text.
No special formatting here.`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('Empty or null input', () => {
        expect(convert_unordered_lists_to_markdown("")).toBe("");
        expect(convert_unordered_lists_to_markdown(null as any)).toBe("");
        expect(convert_unordered_lists_to_markdown(undefined as any)).toBe("");
    });
    
    test('List at beginning of text', () => {
        const input = `* First item
* Second item
* Third item
Regular text follows.`;
        
        const expected = `* First item
* Second item
* Third item

Regular text follows.`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });
    
    test('List at end of text', () => {
        const input = `Description text here.
Available options:
* Option 1
* Option 2
* Option 3`;
        
        const expected = `Description text here.
Available options:

* Option 1
* Option 2
* Option 3`;
        
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toBe(expected);
    });

    test('Code blocks are not modified', () => {
        const input = "Example:\n```c\n- a\n- b\n  c\n```\nEnd";
        expect(convert_unordered_lists_to_markdown(input)).toBe(input);
    });

    test('Lists before and after a code block', () => {
        const input = "* a\n* b\n```\n- x\n- y\n```\n* c\n* d";
        const result = convert_unordered_lists_to_markdown(input);
        expect(result).toContain("* a\n* b\n");
        expect(result).toContain("```\n- x\n- y\n```");
        expect(result).toContain("* c\n* d");
    });

    test('Nested lists keep the indentation', () => {
        const input = "Modes:\n * Normal\n   - Fast\n   - Slow\n * Low";
        expect(convert_unordered_lists_to_markdown(input))
            .toBe("Modes:\n\n* Normal\n  * Fast\n  * Slow\n* Low");
    });

    test('Text after the list with the same indentation is not part of the item', () => {
        expect(convert_unordered_lists_to_markdown(" Modes:\n * a\n * b\n   more b\n Text"))
            .toBe(" Modes:\n\n* a\n* b more b\n\n Text");
    });

    test('Windows break lines', () => {
        expect(convert_unordered_lists_to_markdown("Modes:\r\n* a\r\n* b\r\n"))
            .toContain("* a\n* b");
    });

    test.each([
        "result = a\n*b\n*c",
        "Range from\n-5\n-10",
        "Title\n-----\n*****\nText",
        "**bold** text\n**more** text",
        "a - b\nc * d",
    ])('Text that is not a list is not modified: %j', (input) => {
        expect(convert_unordered_lists_to_markdown(input)).toBe(input);
    });
});

describe('Unordered lists inside a table', () => {
    test('Each item is in one line', () => {
        expect(normalize_description("Modes:\n* Normal\n* Low\nEnd text"))
            .toBe("Modes:<br>• Normal<br>• Low<br>End text");
    });

    test('Only a list', () => {
        expect(normalize_description("- a\n- b")).toBe("• a<br>• b");
    });

    test('The result never has break lines', () => {
        expect(normalize_description("Text\n\n* a\n  more\n* b\n\nEnd\n```\n- x\n- y\n```")).not.toContain("\n");
    });

    test('Descriptions without lists are the same as before', () => {
        expect(normalize_description("One line\nother line\n\nparagraph")).toBe("One line other line<br> paragraph");
        expect(normalize_description("* only one")).toBe("* only one");
        expect(normalize_description("")).toBe("");
    });
});

describe('Unordered lists in the documentation', () => {
    const VHDL = `--! Modes of the block:
--! * Normal mode
--! * Low power mode
--! Text after the list.
--!
--! \`\`\`c
--! - code_a
--! - code_b
--! \`\`\`
entity test_list is
port (
    --! Selection:
    --! - zero
    --! - one
    --! End of port.
    sel : in std_logic;
    clk : in std_logic --! Clock - main
);
end entity;
`;
    const VERILOG = `//! Modes of the block:
//! * Normal mode
//! * Low power mode
//! Text after the list.
module test_list (
    input sel, //! Selection
    input clk  //! Clock - main
);
endmodule
`;

    function get_config(): t_documenter_options {
        return {
            generic_visibility: cfg.e_documentation_general_generics.all,
            port_visibility: cfg.e_documentation_general_ports.all,
            signal_visibility: cfg.e_documentation_general_signals.all,
            constant_visibility: cfg.e_documentation_general_constants.all,
            type_visibility: cfg.e_documentation_general_types.all,
            task_visibility: cfg.e_documentation_general_tasks.all,
            function_visibility: cfg.e_documentation_general_functions.all,
            instantiation_visibility: cfg.e_documentation_general_instantiations.all,
            process_visibility: cfg.e_documentation_general_process.all,
            language: cfg.e_documentation_general_language.english,
            vhdl_symbol: '!',
            verilog_symbol: '!',
            enable_fsm: false
        };
    }

    async function get_document(code: string, lang: LANGUAGE, output_type: doc_output_type): Promise<string> {
        const result = await new Documenter().get_document(code, lang, get_config(), false, '', os.tmpdir(), false, output_type);
        expect(result.error).toBe(false);
        return result.document;
    }

    test.each([[LANGUAGE.VHDL, VHDL], [LANGUAGE.VERILOG, VERILOG]])('HTML %s', async (lang, code) => {
        const html = (await get_document(code, lang, doc_output_type.HTML)).replace(/>\s+</g, '><');
        expect(html).toContain('<ul><li>Normal mode</li><li>Low power mode</li></ul>');
        expect(html).toMatch(/<p>\s*Text after the list\./);
        expect(html).toContain('Clock - main');
    });

    test.each([[LANGUAGE.VHDL, VHDL], [LANGUAGE.VERILOG, VERILOG]])('Markdown %s', async (lang, code) => {
        const markdown = await get_document(code, lang, doc_output_type.MARKDOWN);
        expect(markdown).toMatch(/\n\n\* Normal mode\n\* Low power mode\n\n\s*Text after the list\./);
        expect(markdown).toContain('Clock - main');
    });

    test.each([doc_output_type.HTML, doc_output_type.MARKDOWN])('Port table and code block in %s', async (output) => {
        const document = await get_document(VHDL, LANGUAGE.VHDL, output);
        expect(document).toMatch(/Selection:<br ?\/?>\s*• zero<br ?\/?>\s*• one<br ?\/?>\s*End of port\./);
        expect(document).toMatch(/- code_a(<br>)?\s+- code_b/);
        expect(document).not.toContain('* code_a');
    });
});
