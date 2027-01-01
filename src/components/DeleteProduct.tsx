import { useStore } from '../app/store';
import { productStock } from '../domain/rules';
import type { Product } from '../domain/types';
import { Modal } from './ui';

/** Chỉ người có quyền xóa sản phẩm mới thấy, và server kiểm tra lại quyền đó. */
export function DeleteProduct({ product: p, onClose, onDeleted }: { product: Product; onClose: () => void; onDeleted?: () => void }) {
  const { db, run } = useStore();
  const stock = p.isService ? 0 : productStock(db, p.id);
  const variants = db.variants.filter((v) => v.productId === p.id).length;
  const orders = db.orders.filter((o) => o.lines.some((l) => l.productId === p.id)).length;
  const remove = async () => { if (await run('product.delete', { id: p.id }, `Đã xóa ${p.name}.`)) { onClose(); onDeleted?.(); } };
  return (
    <Modal open onClose={onClose} title={`Xóa ${p.name}?`}>
      <ul className="list-disc space-y-1.5 pl-5 text-[13.5px]">
        <li>Sản phẩm{variants > 0 && <> và <b>{variants} biến thể</b></>} biến mất khỏi danh sách, bán hàng và kho. Không khôi phục lại được.</li>
        {stock > 0 && <li className="text-danger">Kho đang còn <b>{stock} {p.unit.toLowerCase()}</b>, số tồn này sẽ về 0.</li>}
        {orders > 0 && <li><b>{orders} đơn cũ</b> và báo cáo vẫn giữ nguyên tên, giá của sản phẩm.</li>}
      </ul>
      {p.status === 'active' && <p className="mt-3 text-[12.5px] text-muted">Nếu chỉ tạm ngừng bán, hãy dùng nút Ẩn.</p>}
      <div className="mt-4 flex justify-end gap-2"><button className="btn btn-secondary" onClick={onClose}>Đóng</button><button className="btn btn-danger" onClick={() => void remove()}>Xóa sản phẩm</button></div>
    </Modal>
  );
}
