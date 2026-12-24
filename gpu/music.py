"""Kaggle GPU job: original instrumental beds with ACE-Step 1.5 (MIT), one per scene."""
import glob
import json
import os
import subprocess
import sys

ACE_REPO = "https://github.com/ace-music/ace-step-1.5"
ACE_SHA = "2e59c9d00d62c86ddb3d3b779203a20663f001f7"   # pinned, MIT
HF_MAIN = ("ACE-Music/Ace-Step1.5", "19671f406d603126926c1b7e2adc169acbcade22")  # MIT weights
WORK, ACE = "/kaggle/working", "/tmp/ace"


def sh(cmd: str) -> None:
    print("+", cmd, flush=True)
    subprocess.run(cmd, shell=True, check=True)


job = json.loads('__CONFIG__')
sh("nvidia-smi --query-gpu=name,memory.total --format=csv")
sh(f"git clone -q {ACE_REPO} {ACE} && git -C {ACE} checkout -q {ACE_SHA}")
# The T4 is pre-Ampere: ACE-Step hardcodes float16 there, which overflows into NaN latents.
# At this commit ACESTEP_DTYPE is only mentioned in an error hint, so force float32 in the source.
orch = f"{ACE}/acestep/core/generation/handler/init_service_orchestrator.py"
code = open(orch).read()
assert code.count("self.dtype = torch.float16\n") == 1, "dtype line moved; re-check the patch"
open(orch, "w").write(code.replace("self.dtype = torch.float16\n", "self.dtype = torch.float32\n"))
sh(f"pip install -q uv && cd {ACE} && uv sync -q")
sh(f"cd {ACE} && .venv/bin/python -c \"from huggingface_hub import snapshot_download as d; "
   f"d('{HF_MAIN[0]}', revision='{HF_MAIN[1]}', local_dir='checkpoints')\"")

runner = f"""
import json, shutil, sys
sys.path.insert(0, {ACE!r})
from acestep.handler import AceStepHandler
from acestep.llm_inference import LLMHandler
from acestep.inference import GenerationParams, GenerationConfig, generate_music
job = json.loads({json.dumps(json.dumps(job))})
dit, llm = AceStepHandler(), LLMHandler()
dit.initialize_service(project_root={ACE!r}, config_path="acestep-v15-turbo", device="cuda", offload_to_cpu=True)
llm.initialize(checkpoint_dir={ACE!r} + "/checkpoints", lm_model_path="acestep-5Hz-lm-1.7B", backend="pt", device="cuda", offload_to_cpu=True)
for t in job:
    for sd in t["seeds"]:
        p = GenerationParams(task_type="text2music", caption=t["caption"], lyrics="[Instrumental]", instrumental=True, bpm=t["bpm"],
                             keyscale=t["key"], duration=t["duration"], inference_steps=8, shift=3.0, seed=sd)
        r = generate_music(dit, llm, p, GenerationConfig(batch_size=1, audio_format="wav", use_random_seed=False, seeds=[sd]), save_dir={WORK!r} + "/raw")
        if not r.success:
            print("[ace] FAILED", t["id"], sd, r.error, flush=True)
            continue
        out = f"{WORK}/music_{{t['id']}}_{{sd}}.wav"
        shutil.copy(r.audios[0]["path"], out)
        print("[ace] wrote", out, flush=True)
"""
open(f"{ACE}/run_job.py", "w").write(runner)
sh(f"cd {ACE} && .venv/bin/python run_job.py 2>&1 | tee {WORK}/ace_log.txt")
sh(f"rm -rf {WORK}/raw; ls -la {WORK}")
