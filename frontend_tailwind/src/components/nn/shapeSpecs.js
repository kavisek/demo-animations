// Tensor shapes for the ShapeStrip on each architecture page. Sizes are the published ones;
// where a width isn't public it's labelled `d` and drawn at an illustrative size.
import { LAYER_COLORS } from "@/components/nn/nnKit";

const GREY = "#6b7280";
const EMB = "#9ca3af";
const ATTN = LAYER_COLORS.conv;
const FFN = LAYER_COLORS.dense;
const MAMBA = LAYER_COLORS.pool;
const MOE = LAYER_COLORS.bottleneck;
const HEAD = LAYER_COLORS.output;
const STATE = "#7c3aed";
const n = (v) => v.toLocaleString();
const D_UNKNOWN = 2048; // drawing size for unpublished widths

export function bertShapes(size, T, task) {
  const d = size.hidden;
  const V = 30522;
  const nsp = task === "Next sentence";
  return [
    { name: "Tokens", dims: [T], color: GREY, op: "Token IDs from the WordPiece tokenizer (30,522-word vocabulary)", note: "One integer per token" },
    { name: "Embeddings", dims: [T, d], label: `${T}×${n(d)}`, color: EMB, op: "Token + segment + position embeddings, added together", params: V * d + 512 * d + 2 * d },
    { name: "Self-attention", dims: [T, d], label: `${T}×${n(d)}`, color: ATTN, op: `${size.heads} heads of ${d / size.heads} dims; every token reads every other token`, params: 4 * d * d + 4 * d, note: "Q, K, V, and output projections, one block" },
    { name: "FFN up", dims: [T, 4 * d], label: `${T}×${n(4 * d)}`, color: FFN, op: `Each token widened to ${n(4 * d)} numbers, then GELU`, params: d * 4 * d + 4 * d, note: "One block" },
    { name: "FFN down", dims: [T, d], label: `${T}×${n(d)}`, color: FFN, op: `Back to ${n(d)}. The block (attention + FFN) repeats ${size.layers} times`, params: 4 * d * d + d, note: "One block" },
    nsp
      ? { name: "[CLS] state", dims: [d], label: n(d), color: ATTN, op: "The final vector at [CLS], summarising both sentences", note: "Picked out of the last layer's output" }
      : { name: "[MASK] state", dims: [d], label: n(d), color: ATTN, op: "The final vector at the [MASK] position", note: "Picked out of the last layer's output" },
    nsp
      ? { name: "NSP logits", dims: [2], color: HEAD, op: "IsNext vs. NotNext", params: 2 * d + 2 }
      : { name: "MLM logits", dims: [V], label: n(V), color: HEAD, op: "A score for every word in the vocabulary", note: "Output weights are shared with the token embeddings" },
    { name: "Prediction", dims: [1], color: HEAD, op: nsp ? "Softmax, then the larger of the two" : "Softmax, then the top word", note: "No learned parameters" },
  ];
}

export function gptShapes(sizeName, size, T) {
  const d = size.hidden;
  const V = sizeName === "GPT-1" ? 40478 : 50257;
  return [
    { name: "Tokens", dims: [T], color: GREY, op: `Byte-pair-encoded token IDs (${n(V)}-token vocabulary)`, note: "Grows by one with every generated token" },
    { name: "Embeddings", dims: [T, d], label: `${T}×${n(d)}`, color: EMB, op: "Token + position embeddings", params: V * d + size.context * d },
    { name: "Masked attention", dims: [T, d], label: `${T}×${n(d)}`, color: ATTN, op: `${size.heads} heads; each token reads only itself and earlier tokens`, params: 4 * d * d + 4 * d, note: "One block" },
    { name: "FFN up", dims: [T, 4 * d], label: `${T}×${n(4 * d)}`, color: FFN, op: `Widened to ${n(4 * d)}, then GELU`, params: d * 4 * d + 4 * d, note: "One block" },
    { name: "FFN down", dims: [T, d], label: `${T}×${n(d)}`, color: FFN, op: `Back to ${n(d)}. The block repeats ${size.layers} times`, params: 4 * d * d + d, note: "One block" },
    { name: "Last token", dims: [d], label: n(d), color: ATTN, op: "Only the final position's vector predicts what comes next", note: "Picked out of the last layer's output" },
    { name: "Logits", dims: [V], label: n(V), color: HEAD, op: "A score for every token in the vocabulary", note: "Output weights are shared with the token embeddings" },
    { name: "Next token", dims: [1], color: HEAD, op: "Sampled or the top token, then appended to the input", note: "No learned parameters" },
  ];
}

export function multimodalShapes(T) {
  return [
    { name: "Image", dims: [64, 64, 3], label: "H×W×3", color: MAMBA, op: "The input picture, as RGB pixels", note: "Input resolution isn't published" },
    { name: "Image tokens", dims: [4, D_UNKNOWN], label: "4×d", color: MAMBA, op: "Vision encoder output, projected to the transformer's width", note: "Shown as 4 tokens; real images use many more" },
    { name: "Text tokens", dims: [6], color: GREY, op: "“What is in this image?” as token IDs", note: "One integer per token" },
    { name: "Joint sequence", dims: [T, D_UNKNOWN], label: `${T}×d`, color: EMB, op: "Image tokens, then text, then the answer so far, in one sequence", note: "Width d isn't published" },
    { name: "Decoder output", dims: [T, D_UNKNOWN], label: `${T}×d`, color: ATTN, op: "After every causal layer; each token has read all earlier tokens, image included", note: "Depth and width aren't published" },
    { name: "Last token", dims: [D_UNKNOWN], label: "d", color: ATTN, op: "The final position's vector", note: "Picked out of the last layer's output" },
    { name: "Logits", dims: [100000], label: "vocab", color: HEAD, op: "A score for every token in the vocabulary", note: "Vocabulary size isn't published" },
    { name: "Next token", dims: [1], color: HEAD, op: "Appended to the sequence; the loop runs again", note: "No learned parameters" },
  ];
}

export function sparseMoeShapes(size) {
  const d = 2880;
  const V = 201088;
  const E = size.experts;
  return [
    { name: "Tokens", dims: [5], color: GREY, op: `o200k_harmony token IDs (${n(V)}-token vocabulary)`, note: "One integer per token" },
    { name: "Embeddings", dims: [5, d], label: `5×${n(d)}`, color: EMB, op: "Token embeddings; positions come from RoPE inside attention", params: V * d },
    { name: "Queries", dims: [5, 4096], label: "5×64×64", color: ATTN, op: "64 query heads of 64 dims each", params: d * 4096 + 4096, note: "One layer" },
    { name: "Keys, values", dims: [5, 512], label: "5×8×64 each", color: ATTN, op: "Only 8 key-value heads, each shared by 8 query heads (grouped-query attention)", params: 2 * (d * 512 + 512), note: "One layer; shrinks the KV cache 8×" },
    { name: "Attention out", dims: [5, d], label: `5×${n(d)}`, color: ATTN, op: "Heads concatenated and projected back to the residual width", params: 4096 * d + d, note: "One layer" },
    { name: "Router scores", dims: [5, E], label: `5×${E}`, color: MOE, op: `One score per expert for every token; the top ${size.topK} are kept`, params: d * E + E, note: "One layer" },
    { name: "Expert outputs", dims: [5 * size.topK, d], label: `5×${size.topK}×${n(d)}`, color: MOE, op: `Each token's ${size.topK} chosen experts (SwiGLU MLPs) run on it`, note: `The other ${E - size.topK} experts are skipped` },
    { name: "Mixed", dims: [5, d], label: `5×${n(d)}`, color: MOE, op: `Gate-weighted sum of the ${size.topK} expert outputs, added to the residual. Repeats for ${size.layers} layers`, note: "No learned parameters in the sum" },
    { name: "Logits", dims: [V], label: n(V), color: HEAD, op: "Unembedding: a score for every token", params: V * d },
  ];
}

export function hybridShapes() {
  const d = 4096;
  const V = 65536;
  return [
    { name: "Tokens", dims: [7], color: GREY, op: `Token IDs (${n(V)}-token vocabulary)`, note: "One integer per token" },
    { name: "Embeddings", dims: [7, d], label: `7×${n(d)}`, color: EMB, op: "Token embeddings only: Mamba layers track word order, so no position embeddings", params: V * d },
    { name: "Mamba expand", dims: [7, 2 * d], label: `7×${n(2 * d)}`, color: MAMBA, op: "Each token projected to 2× width before the scan", note: "Expansion factor 2" },
    { name: "SSM state", dims: [16, 2 * d], label: `${n(2 * d)}×16`, color: STATE, op: "The recurrent state: 16 numbers per channel, updated token by token", note: "The same size at token 7 or token 256,000" },
    { name: "Mamba out", dims: [7, d], label: `7×${n(d)}`, color: MAMBA, op: "Projected back to the residual width" },
    { name: "Attention", dims: [7, d], label: `7×${n(d)}`, color: ATTN, op: "1 layer in 8: 32 query heads, 8 key-value heads", note: "The only layers with a KV cache" },
    { name: "Router scores", dims: [7, 16], label: "7×16", color: MOE, op: "One score per expert per token; the top 2 are kept", params: d * 16, note: "One MoE layer" },
    { name: "Expert outputs", dims: [14, d], label: `7×2×${n(d)}`, color: MOE, op: "Each token's 2 chosen experts run on it", note: "MoE on every other layer" },
    { name: "Logits", dims: [V], label: n(V), color: HEAD, op: "A score for every token in the vocabulary", note: "After 32 layers" },
  ];
}

export function jepaShapes(video) {
  return [
    video
      ? { name: "Clip", dims: [224, 224, 16], label: "16×224×224×3", color: MAMBA, op: "16 video frames", count: `${n(16 * 224 * 224 * 3)} values`, note: "V-JEPA works on short clips" }
      : { name: "Image", dims: [224, 224, 3], label: "224×224×3", color: MAMBA, op: "The input image", note: "I-JEPA's standard resolution" },
    video
      ? { name: "Patches", dims: [64, 1024], label: "N×1,024", color: EMB, op: "Spatiotemporal patches (tubelets) across frames, each embedded", note: "Width shown for ViT-L" }
      : { name: "Patches", dims: [256, 1280], label: "256×1,280", color: EMB, op: "16×16 grid of 14-pixel patches, each embedded (ViT-H/14)", note: "Width 1,280 for ViT-H" },
    { name: "Context set", dims: [120, 1280], label: "C×1,280", color: ATTN, op: "Only the context patches: the context block minus every target patch", note: "C varies with each sampled mask" },
    { name: "Context encoding", dims: [120, 1280], label: "C×1,280", color: ATTN, op: "Context encoder (ViT) output; trained by gradients" },
    { name: "Predictor input", dims: [200, 384], label: "(C+M)×384", color: FFN, op: "Context encodings projected to the predictor's narrower width, plus a mask token at each target position", note: "M = number of target patches" },
    { name: "Predicted", dims: [80, 1280], label: "M×1,280", color: FFN, op: "Predicted embeddings of the target patches" },
    { name: "Targets", dims: [80, 1280], label: "M×1,280", color: STATE, op: "The EMA target encoder's embeddings at the same positions; no gradients" },
    { name: "L2 loss", dims: [1], color: HEAD, op: "Average squared distance between predicted and target embeddings", note: "The only training signal" },
  ];
}

export function system1Shapes(encoder, readout) {
  if (encoder)
    return [
      { name: "Packed input", dims: [44], label: "44 (≤ 512)", color: GREY, op: "[CLS] question + type [SEP] [MASK] option × 4 [SEP] ticket [SEP]", note: "Capped at 512 tokens" },
      { name: "Encoder output", dims: [44, 1024], label: "44×1,024", color: ATTN, op: "Bidirectional encoder, width 1,024 (ModernBERT-large class)", params: "395M", note: "Whole encoder" },
      { name: "[MASK] states", dims: [4, 1024], label: "4×1,024", color: ATTN, op: "The hidden vectors at the four [MASK] slots, one per option", note: "Gathered by position" },
      { name: "Decision head", dims: [4, 1024], label: "4×1,024", color: MOE, op: "2-layer transformer across the option vectors, then an MLP scorer", params: "≈26M", note: "Whole head" },
      { name: "Option logits", dims: [4], color: MOE, op: "One raw score per option" },
      { name: "Probabilities", dims: [4], color: HEAD, op: "Softmax of logits ÷ T, with T tuned per question type and k", note: "One parameter: the temperature" },
      { name: "Act / escalate", dims: [2], color: STATE, op: "A separate binary head on the encoder output", note: "Flags ambiguous inputs" },
    ];
  const read = {
    "Logit reading": { name: "Letter logits", op: "The 4 entries for A, B, C, D picked out of the vocabulary logits", note: "No new weights" },
    "Endpoint head": { name: "Option scores", op: "A small head replaces the LM head: last state → 4 scores", note: "Trained on decisions" },
    "Pointer head": { name: "Pointer scores", op: "The last state compared with each option's own token span", note: "LoRA adapters in the decoder" },
  }[readout];
  return [
    { name: "Prompt", dims: [45], color: GREY, op: "Ticket, question, and lettered options as text", note: "One integer per token" },
    { name: "Decoder output", dims: [45, D_UNKNOWN], label: "45×d", color: ATTN, op: "Small causal LLM, one forward pass", note: "Width depends on the model" },
    { name: "Last state", dims: [D_UNKNOWN], label: "d", color: ATTN, op: "The final position's vector, where the answer would start" },
    ...(readout === "Logit reading" ? [{ name: "Vocab logits", dims: [150000], label: "vocab", color: HEAD, op: "The usual next-token scores over the whole vocabulary", note: "Computed by the unchanged LM head" }] : []),
    { name: read.name, dims: [4], color: MOE, op: read.op, note: read.note },
    { name: "Probabilities", dims: [4], color: HEAD, op: "Temperature-scaled softmax over the 4 options" },
  ];
}

export function system2Shapes(thinkTokens, answerTokens) {
  const T = 30 + thinkTokens;
  return [
    { name: "Prompt", dims: [30], color: GREY, op: "The escalated ticket and question", note: "One integer per token" },
    { name: "KV cache", dims: [T, D_UNKNOWN], label: `${n(T)}×d per layer`, color: STATE, op: "Keys and values for every token so far, so each new token needs only one pass", note: "Grows by one row per thinking token" },
    { name: "Last state", dims: [D_UNKNOWN], label: "d", color: ATTN, op: "The newest position's vector after every layer" },
    { name: "Logits", dims: [100000], label: "vocab", color: HEAD, op: "A score for every token in the vocabulary" },
    { name: "Next token", dims: [1], color: HEAD, op: "Sampled, appended, and fed back in: the loop runs once per token", note: "No learned parameters" },
    { name: "Thinking", dims: [Math.max(1, thinkTokens)], label: `${n(thinkTokens)} tokens`, color: STATE, op: "Everything generated before the answer", note: `${n(thinkTokens)} forward passes` },
    { name: "Answer", dims: [answerTokens], label: `${answerTokens} tokens`, color: HEAD, op: "What the user sees, written after thinking ends", note: `${answerTokens} more passes` },
  ];
}

// Plain-language explanation of each layer, shown in the strip's hover tooltip. Keyed by layer
// name; a layer can override it with its own `about`.
export const LAYER_ABOUT = {
  Tokens: "The text split into pieces (words or parts of words) and turned into integer IDs. This is all the model ever sees of the text.",
  Prompt: "The input text as token IDs: the ticket, the question, and any instructions.",
  "Packed input": "Question, option slots, and ticket packed into one sequence, so a single pass can read them all together.",
  "Text tokens": "The words of the question as token IDs, placed after the image tokens in the same sequence.",
  Embeddings: "A lookup table turns each token ID into a learned vector. Position information (and, in BERT, which sentence a token is in) is added here or inside attention.",
  "Self-attention": "Every token compares itself with every other token and mixes in what's relevant, so “bank” can tell a river bank from a savings bank by reading its neighbours.",
  "Masked attention": "Like self-attention, but each token may only look at itself and earlier tokens. That's what lets the model be trained to predict the next word without seeing it.",
  Queries: "Each token asks a question of the others: “what am I looking for?”. Split into many heads, so different heads can look for different things.",
  "Keys, values": "Keys say “what I contain”, values say “what I'll hand over if picked”. Sharing them across groups of query heads keeps the cache of past tokens small.",
  "Attention out": "The heads' answers stitched back together and projected to the model's width, then added to the token's running vector (the residual stream).",
  Attention: "The occasional full-attention layer. It gives exact recall of any earlier token, which the Mamba layers can only approximate.",
  "FFN up": "The feed-forward network widens each token's vector about 4× and applies a nonlinearity. Much of a model's stored knowledge lives in these weights.",
  "FFN down": "Projects the widened vector back to the model's width. With attention, this completes one block; the model stacks many identical blocks.",
  "Mamba expand": "A Mamba layer first widens each token, preparing it to be folded into a running memory.",
  "SSM state": "A fixed-size memory updated one token at a time. Unlike attention's cache, it doesn't grow with the length of the text.",
  "Mamba out": "The state's reading for each token, projected back to the model's width and added to the residual stream.",
  "Router scores": "A small linear layer scores every expert for each token. Only the top few experts are run, so most of the model's weights sit idle for any one token.",
  "Expert outputs": "Each chosen expert, an ordinary feed-forward network, processes the token independently.",
  Mixed: "The chosen experts' outputs averaged, weighted by the router's scores, then added to the residual stream.",
  "[MASK] state": "The final vector at the hidden word's position. After every layer of attention, it encodes what the context suggests belongs there.",
  "[CLS] state": "The final vector at the special first token, trained to summarise the whole input for sentence-level tasks.",
  "[MASK] states": "The final vectors at the option slots. Each has read the ticket and the other options, so it represents how well its option fits.",
  "Last token": "The vector at the newest position. Because attention is causal, it's the only one that has read the entire input, so it alone predicts what comes next.",
  "Last state": "The vector at the newest position after the final layer: the model's whole understanding of the input so far, compressed into one vector.",
  "Encoder output": "One contextual vector per input token after the full encoder. Attention runs in both directions, so every token has read every other.",
  "Decoder output": "One vector per position after all causal layers. Each has read everything before it, including the image tokens.",
  Logits: "Raw scores, one per vocabulary token, made by comparing the last vector with every token's embedding. Higher means more likely next.",
  "MLM logits": "A score for every word in the vocabulary as a filler for the [MASK]. Training pushes up the score of the word that was actually hidden.",
  "NSP logits": "Two scores: does sentence B really follow sentence A, or was it picked at random?",
  "Vocab logits": "The ordinary next-token scores over the whole vocabulary, from the model's unchanged language-model head.",
  "Letter logits": "Just the 4 scores for the tokens “A”, “B”, “C”, “D”, read out of the vocabulary logits. No new weights needed.",
  "Option scores": "A small trained head replaces the language-model head and maps the last vector straight to one score per option.",
  "Pointer scores": "The last vector compared with each option's own tokens, so the model “points” at an option rather than naming it.",
  "Option logits": "One raw score per option from the decision head, before they're turned into probabilities.",
  "Decision head": "A small transformer that lets the option vectors compare with each other, then scores each one.",
  Probabilities: "Softmax turns scores into probabilities that sum to 1. Dividing by a tuned temperature first makes them honest about uncertainty.",
  "Act / escalate": "A separate yes/no head: is the model confident enough to act, or should a slower System 2 model or a person look?",
  Prediction: "The highest-probability choice. No learned weights here, just picking the top score.",
  "Next token": "One token is chosen from the probabilities, appended to the input, and the whole model runs again for the next one.",
  Image: "The raw picture as a grid of RGB pixel values.",
  Clip: "A short run of video frames, treated as one input so the model can learn motion as well as appearance.",
  "Image tokens": "A vision encoder cuts the image into patches and turns them into vectors the same width as text tokens, so the transformer can treat them like words.",
  "Joint sequence": "Image tokens and text tokens in one sequence. From here on the model doesn't distinguish them: attention reads both alike.",
  Patches: "The image cut into small squares, each flattened and embedded into a vector: the vision equivalent of tokens.",
  "Context set": "The patches the model is allowed to see. The target regions are removed, so it must infer them.",
  "Context encoding": "The context encoder's vectors for the visible patches. This encoder is the part kept after training.",
  "Predictor input": "Context vectors plus a learned placeholder at each hidden position, telling the predictor where to fill in.",
  Predicted: "The predictor's guess at the hidden regions' embeddings: abstract features, not pixels.",
  Targets: "What the hidden regions actually embed to, from a slowly updated copy of the encoder that sees the whole image.",
  "L2 loss": "The distance between predicted and target embeddings. Training shrinks it, teaching the encoder features that make the hidden parts predictable.",
  "KV cache": "Saved keys and values for every earlier token, so generating the next token needs only one new pass. It grows with every thinking token.",
  Thinking: "Tokens the model writes to itself before answering: plans, checks, and backtracking. Each one costs a full forward pass.",
  Answer: "The tokens the user sees, written after thinking ends and conditioned on all of it.",
};
