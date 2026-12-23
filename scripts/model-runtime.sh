set -euo pipefail
cd "$RUNNER_TEMP"
curl -fsSL --retry 2 https://github.com/ggml-org/llama.cpp/releases/download/b6500/llama-b6500-bin-ubuntu-x64.zip -o runtime.zip
echo '716803084e565fe779bc2d01ea576c418be141f8fabac97509bc6d7c3cd786b2  runtime.zip' | sha256sum -c -
unzip -joq runtime.zip -d llama
chmod +x llama/llama-cli
curl -fsSL --retry 2 https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf -o coder.gguf
echo 'cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046  coder.gguf' | sha256sum -c -
