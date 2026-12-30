import * as vscode from "vscode";
import * as path_lib from "path";
import { create_source_file } from "../utils";
import { t_file } from "colibri/project_manager/common";
import { Project_manager } from "colibri/project_manager/project_manager";
import { suggestToplevel } from "./toplevel";

/**
 * Adds to the project files that come from outside the Files view: the explorer of VSCode or a drop.
 * It shows a message for each file that can't be added.
 * @returns Number of added files
 */
export async function addExternalFiles(prj: Project_manager, uris: readonly vscode.Uri[],
    library: string): Promise<number> {

    const filesToAdd: t_file[] = [];
    const pendingKeys = new Set<string>();
    for (const uri of uris) {
        const sourcePath = uri.fsPath;

        let stat: vscode.FileStat;

        try {
            stat = await vscode.workspace.fs.stat(uri);
        } catch (error) {
            vscode.window.showWarningMessage(
                `Could not access ${path_lib.basename(sourcePath)}: ${String(error)}`
            );
            continue;
        }

        // Reject directories.
        if ((stat.type & vscode.FileType.Directory) !== 0) {
            vscode.window.showWarningMessage(
                `Cannot add directory: ${path_lib.basename(sourcePath)}`
            );
            continue;
        }

        const file = create_source_file(sourcePath, library);
        const key = JSON.stringify([file.name, file.logical_name]);
        const existing = prj.get_file().find(item =>
            item.name === file.name && item.logical_name === file.logical_name
        );
        if (pendingKeys.has(key) || existing?.is_manual) {
            vscode.window.showWarningMessage(
                `Could not add ${path_lib.basename(sourcePath)}: The file is duplicated`
            );
            continue;
        }
        pendingKeys.add(key);
        filesToAdd.push(file);
    }

    if (filesToAdd.length === 0) {
        return 0;
    }
    const result = await prj.add_file_from_array(filesToAdd);
    if (!result.successful) {
        vscode.window.showWarningMessage(`Could not add external files: ${result.msg}`);
    }
    suggestToplevel(prj);
    return result.successful ? filesToAdd.length : 0;
}
