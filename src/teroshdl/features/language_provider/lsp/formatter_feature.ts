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

import type { ServerCapabilities, StaticFeature } from 'vscode-languageclient/node';

/**
 * Disables the formatter of a language server. TerosHDL already formats the code with the formatter of the settings. With
 * two formatters VSCode asks the user which one to use and "Format Document" does nothing until then.
 */
export const disableServerFormatter: StaticFeature = {
    fillClientCapabilities: () => undefined,
    // It is called before the client registers the features of the server
    preInitialize: (capabilities: ServerCapabilities) => {
        delete capabilities.documentFormattingProvider;
        delete capabilities.documentRangeFormattingProvider;
        delete capabilities.documentOnTypeFormattingProvider;
    },
    initialize: () => undefined,
    getState: () => ({ kind: 'static' }),
    clear: () => undefined
};
