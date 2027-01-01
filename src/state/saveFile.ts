import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNative } from './platform';

/** Web: descarga el archivo. En la app: abre "Compartir" para guardarlo o enviarlo. */
export async function saveText(name: string, text: string): Promise<void> {
  if (isNative) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ files: [uri] });
    } catch (e) {
      // Cerrar "Compartir" sin elegir nada no es un fallo.
      if (!/cancel/i.test(String(e))) throw e;
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
