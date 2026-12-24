# Kaggle GPU job: real motion with Wan2.1 VACE 1.3B (Apache 2.0). "depth" clips follow our own 3D pose frame by frame with a
# reference photo; "photo" clips start from a still plate. Pinned revision, safetensors only, no remote code. One process per GPU.
import base64, io, json, os, subprocess, sys, time
CFG = json.loads('__CONFIG__')
OUT = "/kaggle/working/clips"
if len(sys.argv) < 2 or not sys.argv[1].startswith("gpu"):
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "diffusers==0.43.0", "ftfy"], check=True)
    import torch
    n = torch.cuda.device_count(); print("gpus", n, torch.cuda.get_device_name(0), flush=True); os.makedirs(OUT, exist_ok=True)
    from huggingface_hub import snapshot_download
    snapshot_download("Wan-AI/Wan2.1-VACE-1.3B-diffusers", revision="ec4d2cb062b548996b179d493fdd05340de702a1")
    from diffusers import WanVACEPipeline  # the text encoder (11 GB) runs once, on the CPU, before the GPU processes start
    tp = WanVACEPipeline.from_pretrained("Wan-AI/Wan2.1-VACE-1.3B-diffusers", revision="ec4d2cb062b548996b179d493fdd05340de702a1", vae=None, transformer=None, torch_dtype=torch.bfloat16)
    with torch.no_grad(): torch.save({j["id"]: tp.encode_prompt(j["prompt"], CFG["negative"], device="cpu") for j in CFG["jobs"]}, "/tmp/enc.pt")
    del tp; import gc; gc.collect()
    open("/tmp/run.py", "w").write(open(globals().get("__file__", "/kaggle/src/script.py")).read())
    ps = [subprocess.Popen([sys.executable, "/tmp/run.py", f"gpu{i}", str(n)], env={**os.environ, "CUDA_VISIBLE_DEVICES": str(i)}) for i in range(n)]
    print("exit", [p.wait() for p in ps]); sys.exit(0)
me, n = int(sys.argv[1][3:]), int(sys.argv[2])
import torch, numpy as np
from diffusers import AutoencoderKLWan, UniPCMultistepScheduler, WanVACEPipeline, WanVACETransformer3DModel
from PIL import Image
M = dict(pretrained_model_name_or_path="Wan-AI/Wan2.1-VACE-1.3B-diffusers", revision="ec4d2cb062b548996b179d493fdd05340de702a1")
vae = AutoencoderKLWan.from_pretrained(**M, subfolder="vae", torch_dtype=torch.float32)
tr = WanVACETransformer3DModel.from_pretrained(**M, subfolder="transformer", torch_dtype=torch.float16)
pipe = WanVACEPipeline.from_pretrained(**M, vae=vae, transformer=tr, text_encoder=None, tokenizer=None)
pipe.scheduler = UniPCMultistepScheduler.from_config(pipe.scheduler.config, flow_shift=3.0)
enc = torch.load("/tmp/enc.pt", weights_only=True); pipe.enable_model_cpu_offload(); pipe.set_progress_bar_config(mininterval=60)
dec = lambda b: Image.open(io.BytesIO(base64.b64decode(b))).convert("RGB")
def clip(j, steps=None):
    w, h, f = j["w"], j["h"], j["frames"]; ref = dec(CFG["images"][j["image"]]).resize((w, h), Image.LANCZOS)
    if j["kind"] == "depth":
        video = [dec(CFG["depth"][k]).resize((w, h), Image.BICUBIC) for k in j["order"]]
        if CFG.get("room"): room = np.asarray(dec(CFG["room"]).resize((w, h), Image.BICUBIC)); video = [Image.fromarray(np.maximum(np.asarray(v), room)) for v in video]  # nearest surface wins
        mask = [Image.new("L", (w, h), 255)] * f; refs = [ref]
    else:
        video = [ref] + [Image.new("RGB", (w, h), (128, 128, 128))] * (f - 1); mask = [Image.new("L", (w, h), 0)] + [Image.new("L", (w, h), 255)] * (f - 1); refs = None
    p, q = enc[j["id"]]; t = time.time()
    r = pipe(prompt_embeds=p.to("cuda", torch.float16), negative_prompt_embeds=q.to("cuda", torch.float16), video=video, mask=mask, reference_images=refs, conditioning_scale=j.get("scale", 1.0), height=h, width=w, num_frames=f, num_inference_steps=steps or j.get("steps", 25), guidance_scale=5.0, generator=torch.Generator("cpu").manual_seed(j["seed"])).frames[0]
    print("[mem]", j["id"], "steps", steps or j.get("steps", 25), "peak GB", round(torch.cuda.max_memory_allocated() / 2**30, 1), round(time.time() - t), "s", flush=True)
    if steps: return
    a = np.nan_to_num(np.asarray(r)); d = f"{OUT}/{j['id']}"; os.makedirs(d, exist_ok=True)
    for i, x in enumerate(a): Image.fromarray((x * 255).round().clip(0, 255).astype("uint8")).save(f"{d}/{i:03d}.jpg", quality=93)
    print("[clip]", j["id"], a.shape, "mean", round(float(a.mean()), 3), "std", round(float(a.std()), 3), round(time.time() - t), "s", flush=True)
for j in CFG["jobs"][me::n]:
    try:
        try: clip(j, 2)  # two quick steps with the full decode: a memory problem shows up in minutes, not after the long run
        except torch.cuda.OutOfMemoryError: print("[mem]", j["id"], "tiling on", flush=True); vae.enable_tiling(tile_sample_min_height=384, tile_sample_min_width=384); torch.cuda.empty_cache(); clip(j, 2)
        torch.cuda.empty_cache(); clip(j)
    except Exception as e: print("[fail]", j["id"], repr(e)[:400], flush=True); torch.cuda.empty_cache()
