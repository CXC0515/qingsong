import { createRoot } from 'react-dom/client';
import '../../components/glass/runtime/liquid-glass.css';
import { Picker } from './Picker';
import { pickerKitSchema } from './model';

const root = document.getElementById('cnp-root')!;
const kit = pickerKitSchema.safeParse(JSON.parse(document.getElementById('cnp-kit')!.textContent!));
if (kit.success) {
  const { id, students, className, state } = kit.data;
  createRoot(root).render(<Picker students={students} className={className} initial={state} storageKey={'qingsong:offline-picker:' + id} />);
} else {
  root.textContent = '此点名文件的配置无法读取，请回青松重新下载。';
}
