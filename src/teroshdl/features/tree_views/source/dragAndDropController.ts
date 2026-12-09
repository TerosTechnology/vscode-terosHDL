import * as vscode from "vscode";
import * as path_lib from "path";
import * as element from "./element";
import { create_source_file } from "../utils";
import { e_project_type, t_file } from "colibri/project_manager/common";
import { Project_manager } from "colibri/project_manager/project_manager";

const INTERNAL_MIME_TYPE = "application/vnd.code.tree.teroshdl-view-source";

type t_dragged_file = {
    name: string;
    logical_name: string;
};

export class SourceDragAndDropController
    implements vscode.TreeDragAndDropController<element.Source_tree_element> {

    readonly dropMimeTypes = [
        "text/uri-list",
        INTERNAL_MIME_TYPE
    ];

    readonly dragMimeTypes = [
        INTERNAL_MIME_TYPE
    ];

    constructor(
        private project_manager:
            import("colibri/project_manager/multi_project_manager").Multi_project_manager
    ) {}

    private getLibraryFiles(prj: Project_manager, logicalName: string): t_dragged_file[] {
        return prj.get_project_definition().file_manager.get_by_logical_name()
            .find(library => library.name === logicalName)?.file_list
            .filter(file => file.name !== "")
            .map(file => ({ name: file.name, logical_name: file.logical_name })) ?? [];
    }

    async handleDrag(
        source: readonly element.Source_tree_element[],
        dataTransfer: vscode.DataTransfer,
        _token: vscode.CancellationToken
    ): Promise<void> {

        const files = source
            .filter(item => item.contextValue === "source")
            .map(item => ({
                name: item.get_name(),
                logical_name: item.get_logical_name()
            }));

        if (files.length === 0) {
            return;
        }

        dataTransfer.set(
            INTERNAL_MIME_TYPE,
            new vscode.DataTransferItem(JSON.stringify(files))
        );
    }

    async handleDrop(
        target: element.Source_tree_element | undefined,
        dataTransfer: vscode.DataTransfer,
        _token: vscode.CancellationToken
    ): Promise<void> {

        try {
            const prj = this.project_manager.get_selected_project();

            if (prj.getProjectType() === e_project_type.QUARTUS) {
                vscode.window.showWarningMessage(
                    "Drag and drop is not supported for Quartus projects."
                );
                return;
            }

            const internalData = dataTransfer.get(INTERNAL_MIME_TYPE);

            if (internalData !== undefined) {
                await this.handleInternalDrop(target, internalData, prj);
                return;
            }

            const uriData = dataTransfer.get("text/uri-list");

            if (uriData !== undefined) {
                await this.handleExternalDrop(target, uriData, prj);
            }
        } catch (error) {
            vscode.window.showErrorMessage(`Drag and Drop failed: ${String(error)}`);
        }
    }

    private async handleInternalDrop(
        target: element.Source_tree_element | undefined,
        data: vscode.DataTransferItem,
        prj: Project_manager
    ): Promise<void> {

        const rawData = await data.asString();
        let draggedFiles: unknown;
        try {
            draggedFiles = JSON.parse(rawData);
        } catch {
            vscode.window.showErrorMessage("Invalid drag and drop data.");
            return;
        }

        if (!Array.isArray(draggedFiles) || draggedFiles.length === 0) {
            return;
        }

        const files = draggedFiles as t_dragged_file[];

        if (files.some(file =>
            file === null ||
            typeof file !== "object" ||
            Array.isArray(file) ||
            typeof file.name !== "string" ||
            typeof file.logical_name !== "string"
        )) {
            return;
        }

        const selectedKeys = files.map(file =>
            JSON.stringify([file.name, file.logical_name])
        );

        if (new Set(selectedKeys).size !== selectedKeys.length) {
            vscode.window.showErrorMessage(
                "The selection contains files with duplicate names."
            );
            return;
        }

        const projectFiles = prj.get_project_definition().file_manager
            .get_by_logical_name()
            .flatMap(library => library.file_list)
            .filter(file => file.name !== "");
        const orderedFiles = [...files].sort((a, b) => {
            const indexA = projectFiles.findIndex(file =>
                file.name === a.name &&
                file.logical_name === a.logical_name
            );
            const indexB = projectFiles.findIndex(file =>
                file.name === b.name &&
                file.logical_name === b.logical_name
            );
            return indexA - indexB;
        });

        // Drop on empty tree: move all selected files to the root library.
        if (target === undefined) {
            const rootFiles = this.getLibraryFiles(prj, "");
            const selectedKeysInRoot = new Set(orderedFiles.map(file =>
                JSON.stringify([file.name, file.logical_name])
            ));
            const remainingRootFiles = rootFiles.filter(file =>
                !selectedKeysInRoot.has(JSON.stringify([file.name, file.logical_name]))
            );
            const result = await prj.move_and_reorder_files(
                orderedFiles,
                "",
                remainingRootFiles.length
            );

            if (!result.successful) {
                vscode.window.showErrorMessage(result.msg);
            }
            return;
        }

        // Drop on a library.
        if (target.contextValue === "library") {
            const targetLibrary = target.get_logical_name();

            const libraryFiles = this.getLibraryFiles(prj, targetLibrary);

            const selectedKeysInLibrary = new Set(orderedFiles.map(file =>
                JSON.stringify([file.name, file.logical_name])
            ));

            const remainingFiles = libraryFiles.filter(file =>
                !selectedKeysInLibrary.has(
                    JSON.stringify([file.name, file.logical_name])
                )
            );

            const result = await prj.move_and_reorder_files(
                orderedFiles,
                targetLibrary,
                remainingFiles.length
            );

            if (!result.successful) {
                vscode.window.showErrorMessage(result.msg);
            }

            return;
        }

        if (target.contextValue !== "source") {
            return;
        }

        const targetName = target.get_name();
        const targetLibrary = target.get_logical_name();

        // Do nothing if the drop target is part of the selection.
        if (orderedFiles.some(file =>
                file.name === targetName &&
                file.logical_name === targetLibrary
            )
        ) {
            return;
        }

        // Calculate the target position before moving the selected files.
        const libraryFiles = this.getLibraryFiles(prj, targetLibrary);

        const selectedKeysInLibrary = new Set(orderedFiles.map(file =>
            JSON.stringify([file.name, file.logical_name])
        ));

        const remainingFiles = libraryFiles.filter(file =>
            !selectedKeysInLibrary.has(
                JSON.stringify([file.name, file.logical_name])
            )
        );

        const targetIndex = remainingFiles.findIndex(
            file => file.name === targetName
        );

        if (targetIndex === -1) {
            return;
        }

        // Insert all selected files immediately before the target.
        const result = await prj.move_and_reorder_files(
            orderedFiles,
            targetLibrary,
            targetIndex
        );

        if (!result.successful) {
            vscode.window.showErrorMessage(result.msg);
        }
    }

    private async handleExternalDrop(
        target: element.Source_tree_element | undefined,
        data: vscode.DataTransferItem,
        prj: Project_manager
    ): Promise<void> {

        const uriList = await data.asString();

        const uris = uriList
            .split(/\r?\n/)
            .filter(line => line.trim() !== "" && !line.startsWith("#"))
            .map(line => vscode.Uri.parse(line))
            .filter(uri => uri.scheme === "file");

        if (uris.length === 0) {
            return;
        }

        let targetLibrary = "";

        if (target !== undefined) {
            if (target.contextValue === "library") {
                targetLibrary = target.get_logical_name();
            } else if (target.contextValue === "source") {
                targetLibrary = target.get_logical_name();
            } else {
                return;
            }
        }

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

            const file = create_source_file(sourcePath, targetLibrary);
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

        if (filesToAdd.length > 0) {
            const result = await prj.add_file_from_array(filesToAdd);
            if (!result.successful) {
                vscode.window.showWarningMessage(`Could not add external files: ${result.msg}`);
            }
        }
    }
}