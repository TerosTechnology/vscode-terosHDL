// Copyright 2023
// Carlos Alberto Ruiz Naranjo [carlosruiznaranjo@gmail.com]
// Ismael Perez Rojo [ismaelprojo@gmail.com]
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

import * as vscode from 'vscode';
import { Multi_project_manager } from 'colibri/project_manager/multi_project_manager';
import * as utils from './utils/utils';
import { e_formatter_general_formatter_verilog, e_formatter_general_formatter_vhdl } from 'colibri/config/config_declaration';
import { globalLogger } from '../logger';
import { LANGUAGE } from 'colibri/common/general';
import * as FormatterManager from 'colibri/formatter/formatter';
import { keep_indentation } from 'colibri/formatter/selection';

let formatter_vhdl: Formatter | undefined = undefined;
let formatter_verilog: Formatter | undefined = undefined;

class Formatter {

    private manager: Multi_project_manager;
    public lang: LANGUAGE;

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Constructor
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    constructor(lang: LANGUAGE, manager: Multi_project_manager) {
        this.manager = manager;
        this.lang = lang;
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Configuration
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    public get_formatter_name() {
        const config = utils.getConfig(this.manager);
        if (this.lang === LANGUAGE.VHDL) {
            return config.formatter.general.formatter_vhdl;
        }
        else {
            return config.formatter.general.formatter_verilog;
        }
    }

    public get_formatter_config(extraArguments = '') {
        const configCurrent = utils.getConfig(this.manager);
        if (this.lang === LANGUAGE.VHDL) {
            const formatter_name = configCurrent.formatter.general.formatter_vhdl;
            if (formatter_name === e_formatter_general_formatter_vhdl.standalone) {
                return configCurrent.formatter.standalone;
            }
            else if (formatter_name === e_formatter_general_formatter_vhdl.vsg) {
                return configCurrent.tools.vsg;
            }
            else {
                return configCurrent.formatter.standalone;
            }
            }
        else {
            const formatter_name = configCurrent.formatter.general.formatter_verilog;
            if (formatter_name === e_formatter_general_formatter_verilog.istyle) {
                return configCurrent.formatter.istyle;
            }
            else if (formatter_name === e_formatter_general_formatter_verilog.s3sv) {
                return configCurrent.formatter.s3sv;
            }
            else if (formatter_name === e_formatter_general_formatter_verilog.verible) {
                const config = {
                    format_args : `${configCurrent.formatter.verible.format_args} ${extraArguments}`.trim(),
                    path: configCurrent.tools.verible.installation_path
                };
                return config;
            }
            else {
                return configCurrent.formatter.istyle;
            }
        }
    }

    public getFormatter() {
        const formatter_name = this.get_formatter_name();
        const formatter = new FormatterManager.Formatter();
        return formatter.get_formatter(formatter_name);
    }

    public getInstallationPath() : string{
        const formatterName = this.get_formatter_name();
        if (formatterName === e_formatter_general_formatter_verilog.verible) {
            const config = utils.getConfig(this.manager);
            return config.tools.verible.installation_path;
        }
        else if (formatterName === e_formatter_general_formatter_vhdl.vsg) {
            const config = utils.getConfig(this.manager);
            return config.tools.vsg.installation_path;
        }
        return '';
    }

    public async format(code: string, extraArguments = '') {
        const formatter_name = this.get_formatter_name();
        const formater_config = this.get_formatter_config(extraArguments);
        const formatter = new FormatterManager.Formatter();
        const pypath = utils.getConfig(this.manager).general.general.pypath;
        const result = await formatter.format_from_code(formatter_name, code, formater_config, pypath);
        if (result.successful === false){
            globalLogger.info("Error format code.");
            globalLogger.debug(result.command);
            
            // Add detailed error information
            if (result.message) {
                globalLogger.error(`Formatter error details: ${result.message}`);
                
                // Extract line and column information from VSG error messages
                const lineMatch = result.message.match(/@ Line (\d+), Column (\d+)/);
                if (lineMatch) {
                    const line = lineMatch[1];
                    const column = lineMatch[2];
                    globalLogger.error(`Error location: Line ${line}, Column ${column}`);
                }
                
                // Extract expected vs found information
                const expectingMatch = result.message.match(/Expecting : (.+)/);
                const foundMatch = result.message.match(/Found     : (.+)/);
                if (expectingMatch && foundMatch) {
                    globalLogger.error(`Expected: '${expectingMatch[1].trim()}', Found: '${foundMatch[1].trim()}'`);
                }
                
                // Extract file processing error
                const fileErrorMatch = result.message.match(/Error while processing (.+?):/);
                if (fileErrorMatch) {
                    globalLogger.error(`Failed to process file: ${fileErrorMatch[1]}`);
                }
            }
        }
        else{
            globalLogger.info("The code has been formatted successfully.");
        }
        return result;
    }
}

export class Formatter_manager {
    private manager: Multi_project_manager;
    public formatterVhdl: Formatter | undefined;
    public formatterVerilog: Formatter | undefined;

    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    // Constructor
    ////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    constructor(context: vscode.ExtensionContext, manager: Multi_project_manager) {
        this.manager = manager;

        formatter_vhdl = new Formatter(LANGUAGE.VHDL, manager);
        formatter_verilog = new Formatter(LANGUAGE.VERILOG, manager);

        this.formatterVerilog = formatter_verilog;
        this.formatterVhdl = formatter_vhdl;

        const selector = [{ scheme: "file", language: "vhdl" }, { scheme: "file", language: "verilog" },
            { scheme: "file", language: "systemverilog" }];
        context.subscriptions.push(
            vscode.languages.registerDocumentFormattingEditProvider(selector, { provideDocumentFormattingEdits }),
            vscode.languages.registerDocumentRangeFormattingEditProvider(selector,
                { provideDocumentRangeFormattingEdits })
        );
        context.subscriptions.push(
            vscode.commands.registerCommand(
                'teroshdl.format',
                async () => {
                    vscode.commands.executeCommand("editor.action.format");
                }
            )
        );
    }
}

/** Format the code with the formatter of the language. It returns undefined if there is an error. */
async function formatCode(languageId: string, code: string, extraArguments = ''): Promise<string | undefined> {
    const formatter = languageId === 'vhdl' ? formatter_vhdl : formatter_verilog;
    const result = await formatter?.format(code, extraArguments);
    return result?.successful ? result.code_formatted : undefined;
}

export async function provideDocumentFormattingEdits(document: vscode.TextDocument): Promise<vscode.TextEdit[]> {
    const code = await formatCode(document.languageId, document.getText());
    return code === undefined ? [] : [vscode.TextEdit.replace(getDocumentRange(document), code)];
}

/** Format the selected lines, the rest of the document is not modified. */
export async function provideDocumentRangeFormattingEdits(document: vscode.TextDocument,
    range: vscode.Range): Promise<vscode.TextEdit[]> {

    const formatter = document.languageId === 'vhdl' ? formatter_vhdl : formatter_verilog;
    const formatterName = formatter?.get_formatter_name();
    if (formatterName === e_formatter_general_formatter_vhdl.vsg) {
        vscode.window.showInformationMessage('VSG can only format the complete document.');
        return [];
    }

    // Complete lines. If the selection ends at the beginning of a line, that line is not selected
    const lastLine = range.end.character === 0 && range.end.line > range.start.line
        ? range.end.line - 1 : range.end.line;

    if (formatterName === e_formatter_general_formatter_verilog.verible) {
        // Verible needs the complete document
        const formatted = await formatCode(document.languageId, document.getText(),
            `--lines=${range.start.line + 1}-${lastLine + 1}`);
        return formatted === undefined ? [] : [vscode.TextEdit.replace(getDocumentRange(document), formatted)];
    }

    const lines = new vscode.Range(range.start.line, 0, lastLine, document.lineAt(lastLine).text.length);
    const code = document.getText(lines);
    const formatted = code.trim() === '' ? undefined : await formatCode(document.languageId, code);
    return formatted === undefined ? [] : [vscode.TextEdit.replace(lines, keep_indentation(code, formatted))];
}

export const getDocumentRange = (document: vscode.TextDocument): vscode.Range => {
    const lastLineId = document.lineCount - 1;
    return new vscode.Range(
        0,
        0,
        lastLineId,
        document.lineAt(lastLineId).text.length
    );
};