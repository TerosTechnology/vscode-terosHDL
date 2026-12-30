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

import * as vscode from 'vscode';
import * as path_lib from 'path';
import { e_project_type } from 'colibri/project_manager/common';
import { Project_manager } from 'colibri/project_manager/project_manager';
import { check_if_hdl_file } from 'colibri/utils/hdl_utils';

/**
 * Ask the user for one of the HDL sources of the project.
 * @param prj Project.
 * @returns Path of the source or undefined if the user doesn't choose one.
**/
export async function pickToplevel(prj: Project_manager): Promise<string | undefined> {
    const sources = getHdlSources(prj);
    if (sources.length === 0) {
        vscode.window.showWarningMessage(`Project ${prj.get_name()} has no HDL files. Add them first.`);
        return undefined;
    }
    const items = sources.map(source => ({
        label: path_lib.basename(source),
        description: path_lib.dirname(source),
        source: source
    }));
    const item = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select the top level of the project',
        matchOnDescription: true
    });
    return item?.source;
}

function getHdlSources(prj: Project_manager): string[] {
    const sources = prj.get_file().map(file => file.name).filter(name => check_if_hdl_file(name));
    return [...new Set(sources)];
}

/**
 * Suggest to select the top level when the project has HDL sources but no top level.
 * Quartus projects are skipped because the top level comes from the Quartus project.
 * @param prj Project.
**/
export async function suggestToplevel(prj: Project_manager): Promise<void> {
    if (prj.getProjectType() === e_project_type.QUARTUS || prj.get_toplevel_path().length > 0) {
        return;
    }
    const sources = getHdlSources(prj);
    if (sources.length === 0) {
        return;
    }

    const isOnlyOne = sources.length === 1;
    const action = isOnlyOne ? `Use ${path_lib.basename(sources[0])}` : 'Select top level';
    const answer = await vscode.window.showInformationMessage(
        `Project ${prj.get_name()} has no top level. It is needed for the hierarchy and to run the tools.`,
        action
    );
    if (answer !== action) {
        return;
    }

    const source = isOnlyOne ? sources[0] : await pickToplevel(prj);
    if (source !== undefined) {
        await prj.add_toplevel_path(source);
    }
}
