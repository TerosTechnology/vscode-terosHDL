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

import { get_language_from_filepath } from "../utils/file_utils";
import { LANGUAGE } from "../common/general";
import { Base_linter } from "./base_linter";
import * as common from "./common";
import { remove_directory } from "../utils/file_utils";
import { Process } from "../process/process";
import * as logger from "../logger/logger";
import * as fs from "fs";
import * as os from "os";
import * as path_lib from "path";

export class Modelsim extends Base_linter {
    binary = "vlog";
    extra_cmd = "";
    argumentToCheck = ["-help"];

    constructor() {
        super();
    }

    async delete_previus_lint() {
        return true;
    }

    set_binary(file: string, library: string) {
        const file_lang = get_language_from_filepath(file);
        let extra_cmd = "";
        let binary = "";
        if (file_lang === LANGUAGE.VHDL) {
            binary = "vcom";
            extra_cmd = `-quiet -nologo -2008 -work "${library}"`;
        }
        else if (file_lang === LANGUAGE.SYSTEMVERILOG) {
            binary = "vlog";
            extra_cmd = `-quiet -nologo -sv -work "${library}"`;
        }
        else {
            binary = "vlog";
            extra_cmd = `-quiet -nologo -work "${library}"`;
        }
        this.binary = binary;
        this.extra_cmd = extra_cmd;
    }

    /**
     * Create the library where the file is compiled. If the library does not exist, vcom and vlog call vlib
     * by themselves and it can fail.
     * @param library Library path
     * @param options Linter options
     */
    private async create_library(library: string, options: common.l_options): Promise<void> {
        this.binary = "vlib";
        const command = `${this.getToolPath(options.path)} "${library}"`;
        logger.Logger.log(`Creating the ModelSim library with command: ${command}`);

        const result = await new Process().exec_wait(command, { cwd: path_lib.dirname(library) });
        logger.Logger.log(`${library} || ${result.stdout}`);
        logger.Logger.log(`${library} || ${result.stderr}`);
    }

    parse_output(output: string, file: string) {
        const errors_str_lines = output.split(/\r?\n/g);
        const errors: common.l_error[] = [];

        // Parse output lines
        errors_str_lines.forEach((line) => {
            if (line.startsWith('**')) {
                // eslint-disable-next-line max-len
                const regex_exp = /(Error|Warning).+?(?: *?(?:.+?(?:\\|\/))+.+?\((\d+?)\):|)(?: *?near "(.+?)":|)(?: *?\((.+?)\)|) +?(.+)/gm;
                // From https://github.com/dave2pi/SublimeLinter-contrib-vlog/blob/master/linter.py
                const m = regex_exp.exec(line);
                try {
                    //Severity
                    let sev = common.LINTER_ERROR_SEVERITY.WARNING;
                    if (m !== null && m[1].toLocaleLowerCase() === "error") {
                        sev = common.LINTER_ERROR_SEVERITY.ERROR;
                    }
                    else if (m !== null && m[1].toLocaleLowerCase() === "warning") {
                        sev = common.LINTER_ERROR_SEVERITY.WARNING;
                    }
                    else {
                        sev = common.LINTER_ERROR_SEVERITY.INFO;
                    }

                    if (sev !== common.LINTER_ERROR_SEVERITY.INFO) {
                        if (m !== null) {
                            const message = m[5];
                            let code = m[4];
                            // Some errors are not in a line of the file
                            const line = m[2] === undefined ? 0 : parseInt(m[2]) - 1;

                            if (code === undefined) {
                                code = '';
                            }

                            const error: common.l_error = {
                                severity: sev,
                                description: message,
                                code: code,
                                location: {
                                    file: file,
                                    position: [line, 0]
                                }
                            };
                            errors.push(error);
                        }

                    }
                }
                // eslint-disable-next-line no-empty
                catch (e) { }
            }
        });
        return errors;
    }

    async lint(file: string, options: common.l_options): Promise<common.l_error[]> {
        const source_file = file.replace(/\\ /g, ' ');
        const work_directory = fs.mkdtempSync(path_lib.join(os.tmpdir(), "teroshdl_modelsim_"));
        try {
            const library = path_lib.join(work_directory, "work");
            await this.create_library(library, options);

            this.set_binary(file, library);
            const result = await this.exec_linter(file, options);
            return this.parse_output(result.stdout, source_file);
        }
        finally {
            remove_directory(work_directory);
        }
    }
}
