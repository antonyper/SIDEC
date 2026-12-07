export function imprimirPdfBlob(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.src = url;

  function limpiar() {
    iframe.remove();
    URL.revokeObjectURL(url);
  }

  iframe.onload = () => {
    const ventana = iframe.contentWindow;
    if (!ventana) return;
    ventana.focus();
    ventana.print();
    window.addEventListener("focus", limpiar, { once: true });
  };

  document.body.appendChild(iframe);
}
