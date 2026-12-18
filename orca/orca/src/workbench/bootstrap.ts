import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { WORKBENCH_NAME, workbenchDataDirectory } from './identity'

const directory = workbenchDataDirectory()
const data = join(directory, 'orca')
mkdirSync(data, { recursive: true, mode: 0o700 })
app.setName(WORKBENCH_NAME)
app.setPath('userData', data)
process.env.CODEX_WORKBENCH = '1'
process.env.CODEX_WORKBENCH_DATA_DIR = directory
process.env.ORCA_USER_DATA_PATH = data
process.env.ORCA_DEV_USER_DATA_PATH = data
process.env.ORCA_DEV_DOCK_TITLE = WORKBENCH_NAME
process.env.ORCA_DEV_INSTANCE_LABEL = WORKBENCH_NAME
