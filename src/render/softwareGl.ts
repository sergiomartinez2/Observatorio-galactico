let answer: boolean | null = null;

/** True when there is no graphics card behind WebGL, so the scenes have to be simpler. */
export function isSoftwareGl(): boolean {
  if (answer !== null) return answer;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return (answer = true);
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return (answer = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu));
  } catch {
    return (answer = false);
  }
}
