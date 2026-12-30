// Copyright 2026
// Carlos Alberto Ruiz Naranjo [carlosruiznaranjo@gmail.com]
//
// This file is part of TerosHDL
//
// Colibri is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Colibri is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with TerosHDL.  If not, see <https://www.gnu.org/licenses/>.

import * as fs from 'fs';
import * as path_lib from 'path';
import * as json5 from 'json5';
// The same libraries that VSCode uses for the highlighting
import * as oniguruma from 'vscode-oniguruma';
import { IGrammar, INITIAL, parseRawGrammar, Registry } from 'vscode-textmate';

const ROOT = path_lib.join(__dirname, '..', '..');
const read = (file: string) => fs.readFileSync(path_lib.join(ROOT, file), 'utf8');
const contributes = JSON.parse(read('package.json')).contributes;

/** Bit of the metadata of a token that VSCode uses to know if it can be a bracket. */
const BALANCED_BRACKETS_MASK = 1024;

let registry: Registry;

beforeAll(async () => {
    const wasm = fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
    await oniguruma.loadWASM(new Uint8Array(wasm).buffer);
    registry = new Registry({
        onigLib: Promise.resolve({
            createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
            createOnigString: text => new oniguruma.OnigString(text)
        }),
        loadGrammar: async (scope) => {
            const grammar = contributes.grammars.find((inst: any) => inst.scopeName === scope);
            return grammar ? parseRawGrammar(read(grammar.path), grammar.path) : null;
        }
    });
});

async function load_grammar(language: string): Promise<IGrammar> {
    const grammar = contributes.grammars.find((inst: any) => inst.language === language);
    return await registry.loadGrammarWithConfiguration(grammar.scopeName, 1, {
        balancedBracketSelectors: grammar.balancedBracketScopes ?? ['*'],
        unbalancedBracketSelectors: grammar.unbalancedBracketScopes ?? []
    }) as IGrammar;
}

/** Get the words of the code with their most specific scope. */
function get_words(grammar: IGrammar, code: string): { text: string, scopes: string[] }[] {
    let state = INITIAL;
    return code.split('\n').flatMap(line => {
        const result = grammar.tokenizeLine(line, state);
        state = result.ruleStack;
        return result.tokens.map(token => ({
            text: line.slice(token.startIndex, token.endIndex).trim(), scopes: token.scopes
        }));
    }).filter(token => token.text !== '');
}

describe('VHDL highlighting', () => {
    const get_code = (loop: string) => `architecture a of e is
begin
    process (clk)
    begin
        ${loop}
            c <= '1';
        end loop;
        d <= '0';
    end process;
    q <= d;
end architecture a;`;

    it.each([
        ["while ( a = '0' and b = '1' ) loop", ['while', 'loop']],
        ['while loop_count < 3 loop', ['while', 'loop']],
        ['WHILE a LOOP', ['WHILE', 'LOOP']],
        ['for i in 0 to 3 loop', ['for', 'loop']],
        ['loop', ['loop']],
        ['my_label : while a loop', ['while', 'loop']],
    ])('the keywords of the loop: %s', async (loop, keywords) => {
        const words = get_words(await load_grammar('vhdl'), get_code(loop));
        for (const keyword of keywords) {
            const word = words.find(inst => inst.text === keyword);
            expect(word?.scopes.at(-1)).toBe('keyword.reserved.vhdl');
        }
    });

    it.each(["while a = '0' loop", 'for i in 0 to 3 loop', 'loop'])('the loop ends in "end loop": %s', async (loop) => {
        const words = get_words(await load_grammar('vhdl'), get_code(loop));
        const is_loop = (text: string) => words.find(inst => inst.text === text)?.scopes
            .some(scope => /(loop|while|for)_statement/.test(scope));
        expect(is_loop('c')).toBe(true);
        expect(is_loop('d')).toBe(false);
        expect(words.filter(inst => inst.text === 'q')[0].scopes.join()).not.toMatch(/loop|process/);
    });
});

describe.each(['systemverilog', 'verilog'])('Brackets in %s', (language) => {

    /** Get for each "fork" of the line if VSCode looks for its join. */
    async function get_forks(line: string): Promise<boolean[]> {
        const grammar = await load_grammar(language);
        const tokens = grammar.tokenizeLine2(line, INITIAL).tokens;
        return [...line.matchAll(/\bfork\b/g)].map(match => {
            let metadata = 0;
            for (let i = 0; i < tokens.length && tokens[i] <= (match.index as number); i += 2) {
                metadata = tokens[i + 1];
            }
            return (metadata & BALANCED_BRACKETS_MASK) !== 0;
        });
    }

    it.each([
        ['fork', [true]],
        ['    fork : my_fork', [true]],
        ['wait fork;', [false]],
        ['    wait  fork;', [false]],
        ['disable fork;', [false]],
        ['begin wait fork; end', [false]],
        ['wait (a) fork', [true]],
        ['fork a(); join_none wait fork;', [true, false]],
    ])('%s', async (line, expected) => {
        expect(await get_forks(line)).toEqual(expected);
    });

    it('the keywords keep the color', async () => {
        const words = get_words(await load_grammar(language), 'wait fork;');
        expect(words.slice(0, 2).map(word => [word.text, word.scopes.at(-1)])).toEqual([
            ['wait', `keyword.control.${language}`], ['fork', `keyword.control.${language}`]
        ]);
    });
});

describe('VHDL indentation', () => {
    const configuration = json5.parse(read('configs/vhdl.configuration.json'));
    const increase = new RegExp(configuration.indentationRules.increaseIndentPattern);

    it.each([
        "q2 <= data1 when sel = '1' else data0;",
        "q2 <= data1 when sel = '1' else data0; -- comment",
        "q <= a when b else c when d else e;",
        'else a <= b;',
        '-- else',
        'q1 <= d1;',
        'end if;',
        'elsewhere <= a',
    ])('does not increase after: %s', (line) => {
        expect(increase.test(line)).toBe(false);
    });

    it.each([
        'else',
        '    else',
        'else -- comment',
        'else -- comment; with semicolon',
        'elsif a then',
        'if a then',
        "q2 <= data1 when sel = '1' else",
        'else generate',
        'begin',
        'while a loop',
        'port (',
        'process (clk) is',
    ])('increases after: %s', (line) => {
        expect(increase.test(line)).toBe(true);
    });
});

describe('Explorer menu', () => {
    it('has the option to add a file to the project', () => {
        const command = 'teroshdl.view.source.add_from_explorer';
        const menu = contributes.menus['explorer/context'].find((inst: any) => inst.command === command);
        expect(contributes.commands.find((inst: any) => inst.command === command).title).toBe('Add to TerosHDL project');
        for (const language of ['vhdl', 'verilog', 'systemverilog', 'tcl', 'xdc']) {
            expect(menu.when).toContain(`resourceLangId == ${language}`);
        }
        expect(menu.when).toContain('!explorerResourceIsFolder');
    });
});
