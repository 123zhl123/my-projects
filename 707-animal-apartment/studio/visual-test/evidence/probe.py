"""Read public CLI capabilities only. Never starts a conversation or changes flags."""
import json, pathlib, tempfile, subprocess, re, datetime
here=pathlib.Path(__file__).resolve().parent
print(datetime.datetime.now().astimezone().isoformat())
for cli in ['/opt/homebrew/bin/codex','/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex']:
    print(cli)
    def run(*args):
        return subprocess.check_output([cli,*args],text=True,timeout=15)
    print(run('--version').strip())
    print(*[s for s in run('features','list').splitlines() if re.search('image_generation|video|sora',s,re.I)],sep='\n')
    with tempfile.TemporaryDirectory(dir=here) as tmp:
        run('app-server','generate-json-schema','--experimental','--out',tmp)
        paths=list(pathlib.Path(tmp).rglob('*.json'))
        print('schemas',len(paths))
        terms=set()
        for path in paths:
            terms.update(re.findall(r'"([a-zA-Z0-9_./-]*(?:video|sora|imageGen|image_gen|animation)[a-zA-Z0-9_./-]*)"',path.read_text(),re.I))
        print('matched keys/values', sorted(terms))
cache=json.loads((pathlib.Path.home()/'.codex/models_cache.json').read_text())
print(cache.get('client_version'))
for model in cache['models']:
    if model.get('slug')=='gpt-6.3-astra':
        print({k:model.get(k) for k in ['slug','input_modalities','tool_mode','experimental_supported_tools']})
