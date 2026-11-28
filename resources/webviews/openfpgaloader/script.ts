import {
    provideVSCodeDesignSystem,
    vsCodeButton,
    vsCodeTextField,
} from "@vscode/webview-ui-toolkit";

provideVSCodeDesignSystem().register(
    vsCodeButton(),
    vsCodeTextField()
);

const vscode = acquireVsCodeApi();

// Elements
const btnDetect = document.getElementById('btn-detect') as HTMLButtonElement;
const selectDevice = document.getElementById('select-device') as HTMLSelectElement;
const selectBoard = document.getElementById('select-board') as HTMLSelectElement;
const bitstreamFile = document.getElementById('bitstream-file') as any; // vscode-text-field
const btnProgram = document.getElementById('btn-program') as HTMLButtonElement;
const progressBar = document.getElementById('progress-bar') as HTMLDivElement;
const progressText = document.getElementById('progress-text') as HTMLSpanElement;
const statusArea = document.getElementById('status-area') as HTMLDivElement;

// Event Listeners
btnDetect.addEventListener('click', () => {
    updateStatus('Detecting devices...', 'info');
    vscode.postMessage({ command: 'detect' });
});

selectDevice.addEventListener('change', () => {
    const device = selectDevice.options[selectDevice.selectedIndex];
    if (device && device.value) {
        updateStatus('Detecting boards...', 'info');
        vscode.postMessage({ command: 'list_boards', device: device.value });
    }
});

selectBoard.addEventListener('change', () => {
    checkReady();
});

bitstreamFile.addEventListener('input', () => {
    checkReady();
});

btnProgram.addEventListener('click', () => {
    const device = selectDevice.options[selectDevice.selectedIndex].value;
    const board = selectBoard.options[selectBoard.selectedIndex].value;
    const fileName = bitstreamFile.value;

    updateStatus('Programming...', 'info');
    vscode.postMessage({
        command: 'program',
        device: device,
        board: board,
        fileName: fileName
    });
});

// Handle Messages from VS Code
window.addEventListener('message', event => {
    const message = event.data;
    switch (message.command) {
        case 'update-devices':
            updateDeviceDropdown(message.devices);
            break;
        case 'update-boards':
            updateBoardDropdown(message.boards);
            break;
        case 'progress':
            updateProgress(message.percent);
            break;
        case 'status':
            updateStatus(message.message, message.type);
            break;
    }
});

function updateDeviceDropdown(devices: any[]) {
    selectDevice.innerHTML = '<option value="" disabled selected>Select a device</option>';
    devices.forEach(d => {
        const option = document.createElement('option');
        option.value = d.value;
        option.textContent = d.label;
        selectDevice.appendChild(option);
    });
    updateStatus('Devices detected.', 'success');
    checkReady();
}

function updateBoardDropdown(boards: any[]) {
    selectBoard.innerHTML = '<option value="" disabled selected>Select a board</option>';
    boards.forEach(b => {
        const option = document.createElement('option');
        option.value = b.value;
        option.textContent = b.label;
        selectBoard.appendChild(option);
    });
    updateStatus('Boards listed.', 'success');
    checkReady();
}

function updateProgress(percent: number) {
    progressBar.style.width = `${percent}%`;
    progressText.textContent = `${Math.round(percent)}%`;
    if (percent >= 100) {
        checkReady();
    }
}

function updateStatus(message: string, type: string) {
    statusArea.textContent = message;
    statusArea.className = `alert alert-${type}`;
}

function checkReady() {
    const isDeviceSelected = selectDevice.value !== "";
    const isBoardSelected = selectBoard.value !== "";
    const isFileEntered = bitstreamFile.value.trim() !== "";
    
    btnProgram.disabled = !(isDeviceSelected && isBoardSelected && isFileEntered);
}
