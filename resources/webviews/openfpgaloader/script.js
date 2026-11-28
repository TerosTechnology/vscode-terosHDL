const vscode = acquireVsCodeApi();

const btnDetect = document.getElementById('btn-detect');
const selectDevice = document.getElementById('select-device');
const selectBoard = document.getElementById('select-board');
const bitstreamFile = document.getElementById('bitstream-file');
const btnProgram = document.getElementById('btn-program');
const progressBar = document.getElementById('progress-bar');
const statusArea = document.getElementById('status-area');

function updateStatus(message, type = 'secondary') {
    statusArea.textContent = message;
    statusArea.className = `alert alert-${type}`;
}

btnDetect.addEventListener('click', () => {
    updateStatus('Detecting devices...', 'info');
    vscode.postMessage({ command: 'detect' });
});

selectDevice.addEventListener('change', () => {
    updateStatus('Device selected.', 'info');
    vscode.postMessage({ command: 'list_boards', device: selectDevice.value });
    checkFormState();
});

selectBoard.addEventListener('change', () => {
    updateStatus('Board selected.', 'info');
    checkFormState();
});

bitstreamFile.addEventListener('change', () => {
    updateStatus(`File selected: ${bitstreamFile.files[0].name}`, 'info');
    checkFormState();
});

function checkFormState() {
    if (selectDevice.value && selectBoard.value && bitstreamFile.files.length > 0) {
        btnProgram.disabled = false;
    } else {
        btnProgram.disabled = true;
    }
}

btnProgram.addEventListener('click', () => {
    const file = bitstreamFile.files[0];
    if (file) {
        updateStatus('Starting programming...', 'info');
        vscode.postMessage({
            command: 'program',
            device: selectDevice.value,
            board: selectBoard.value,
            fileName: file.name
        });
    }
});

window.addEventListener('message', event => {
    const message = event.data;
    switch (message.command) {
        case 'update-devices':
            selectDevice.innerHTML = '';
            message.devices.forEach(d => {
                const option = document.createElement('option');
                option.value = d.value;
                option.textContent = d.label;
                selectDevice.appendChild(option);
            });
            updateStatus('Devices detected.', 'success');
            checkFormState();
            break;

        case 'update-boards':
            selectBoard.innerHTML = '';
            message.boards.forEach(b => {
                const option = document.createElement('option');
                option.value = b.value;
                option.textContent = b.label;
                selectBoard.appendChild(option);
            });
            updateStatus('Boards listed.', 'success');
            checkFormState();
            break;

        case 'progress':
            const percent = message.percent;
            progressBar.style.width = `${percent}%`;
            progressBar.textContent = `${percent}%`;
            progressBar.setAttribute('aria-valuenow', percent);
            updateStatus(`Programming: ${percent}%`, 'info');
            break;

        case 'status':
            updateStatus(message.message, message.type || 'info');
            if (message.type === 'success') {
                progressBar.style.width = '100%';
                progressBar.textContent = '100%';
                progressBar.setAttribute('aria-valuenow', 100);
            }
            break;

        case 'error':
            updateStatus(message.message, 'danger');
            break;
    }
});
