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

const showInformationMessage = jest.fn();
const registerDocumentFormattingEditProvider = jest.fn();
const registerDocumentRangeFormattingEditProvider = jest.fn();
const format_from_code = jest.fn();

class Range {
    public start: { line: number, character: number };
    public end: { line: number, character: number };

    constructor(start_line: number, start_character: number, end_line: number, end_character: number) {
        this.start = { line: start_line, character: start_character };
        this.end = { line: end_line, character: end_character };
    }
}

jest.mock('vscode', () => ({
    window: { showInformationMessage },
    commands: { registerCommand: jest.fn() },
    languages: { registerDocumentFormattingEditProvider, registerDocumentRangeFormattingEditProvider },
    TextEdit: { replace: (range: unknown, text: string) => ({ range, text }) },
    Range
}), { virtual: true });
jest.mock('../../src/teroshdl/logger', () => ({
    globalLogger: { info: jest.fn(), debug: jest.fn(), error: jest.fn() }
}));
jest.mock('../../src/teroshdl/features/utils/utils', () => ({ getConfig: () => mock_config }));
jest.mock('../../src/colibri/formatter/formatter', () => ({
    Formatter: class {
        format_from_code = format_from_code;
    }
}));

import * as vscode from 'vscode';
import * as cfg from '../../src/colibri/config/config_declaration';
import { Multi_project_manager } from '../../src/colibri/project_manager/multi_project_manager';
import { Formatter_manager, provideDocumentFormattingEdits, provideDocumentRangeFormattingEdits
} from '../../src/teroshdl/features/formatter';

const mock_config = cfg.get_default_config();

const LINES = ['entity e is', 'end entity;', '    if a then', '    b<=c;', '    end if;', '', 'last'];

const get_document = (languageId = 'vhdl') => ({
    languageId: languageId,
    lineCount: LINES.length,
    lineAt: (line: number) => ({ text: LINES[line] }),
    getText: (range?: Range) => range === undefined ? LINES.join('\n')
        : LINES.slice(range.start.line, range.end.line + 1).join('\n')
}) as unknown as vscode.TextDocument;

const range = (...values: [number, number, number, number]) => new Range(...values) as unknown as vscode.Range;

describe('Formatter', () => {
    const { general, verible } = mock_config.formatter;

    beforeEach(() => {
        jest.clearAllMocks();
        general.formatter_vhdl = cfg.e_formatter_general_formatter_vhdl.standalone;
        general.formatter_verilog = cfg.e_formatter_general_formatter_verilog.istyle;
        format_from_code.mockResolvedValue({
            code_formatted: 'if a then\n  b <= c;\nend if;\n', successful: true, command: '', message: ''
        });
        new Formatter_manager({ subscriptions: [] } as unknown as vscode.ExtensionContext,
            {} as Multi_project_manager);
    });

    it('can format a document and a selection', () => {
        for (const register of [registerDocumentFormattingEditProvider, registerDocumentRangeFormattingEditProvider]) {
            const languages = register.mock.calls[0][0].map((inst: { language: string }) => inst.language);
            expect(languages).toEqual(['vhdl', 'verilog', 'systemverilog']);
        }
    });

    it('formats the complete document', async () => {
        const edits = await provideDocumentFormattingEdits(get_document());
        expect(format_from_code.mock.calls[0][1]).toBe(LINES.join('\n'));
        expect(edits).toEqual([{ range: new Range(0, 0, 6, 4), text: 'if a then\n  b <= c;\nend if;\n' }]);
    });

    it.each([
        ['the complete lines', range(2, 0, 4, 11)],
        ['a part of the first and the last line', range(2, 7, 4, 6)],
        ['until the beginning of the next line', range(2, 0, 5, 0)],
    ])('formats only the selection: %s', async (_name, selection) => {
        const edits = await provideDocumentRangeFormattingEdits(get_document(), selection);
        expect(format_from_code.mock.calls[0][1]).toBe('    if a then\n    b<=c;\n    end if;');
        expect(edits).toEqual([{
            range: new Range(2, 0, 4, 11), text: '    if a then\n      b <= c;\n    end if;'
        }]);
    });

    it('does nothing with an empty selection', async () => {
        expect(await provideDocumentRangeFormattingEdits(get_document(), range(5, 0, 5, 0))).toEqual([]);
        expect(format_from_code).not.toHaveBeenCalled();
    });

    it('does not modify the document if the formatter fails', async () => {
        format_from_code.mockResolvedValue({ code_formatted: '', successful: false, command: '', message: '' });
        expect(await provideDocumentFormattingEdits(get_document())).toEqual([]);
        expect(await provideDocumentRangeFormattingEdits(get_document(), range(2, 0, 4, 11))).toEqual([]);
    });

    it('gives the lines to Verible', async () => {
        general.formatter_verilog = cfg.e_formatter_general_formatter_verilog.verible;
        verible.format_args = '--column_limit=80';
        const edits = await provideDocumentRangeFormattingEdits(get_document('systemverilog'), range(2, 0, 5, 0));
        const [, code, options] = format_from_code.mock.calls[0];
        expect(code).toBe(LINES.join('\n'));
        expect(options.format_args).toBe('--column_limit=80 --lines=3-5');
        expect(edits[0].range).toEqual(new Range(0, 0, 6, 4));

        await provideDocumentFormattingEdits(get_document('systemverilog'));
        expect(format_from_code.mock.calls[1][2].format_args).toBe('--column_limit=80');
    });

    it('tells the user that VSG needs the complete document', async () => {
        general.formatter_vhdl = cfg.e_formatter_general_formatter_vhdl.vsg;
        expect(await provideDocumentRangeFormattingEdits(get_document(), range(2, 0, 4, 11))).toEqual([]);
        expect(format_from_code).not.toHaveBeenCalled();
        expect(showInformationMessage).toHaveBeenCalledTimes(1);
    });
});
