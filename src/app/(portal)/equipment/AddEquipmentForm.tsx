import { MAX_EQUIPMENT_IMAGES, MAX_EQUIPMENT_MANUALS } from "@/lib/equipment-shared";
import { storageConfigured } from "@/lib/storage";
import { addEquipment } from "./actions";

const field = "rounded border border-line bg-white px-3 py-2 font-normal";
const primary = "self-start rounded bg-brand px-4 py-2 font-medium text-brand-ink hover:bg-brand-dark";

/**
 * The "add equipment" form, used on the dashboard ("New Equipment: Log here") and on the Equipment list.
 * Anyone signed in can add equipment; the server action checks that. `from="dashboard"` makes it come back to the dashboard.
 */
export function AddEquipmentForm({ from, className = "" }: { from?: "dashboard"; className?: string }) {
  const storage = storageConfigured();
  return (
    <form action={addEquipment} className={`flex flex-col gap-3 ${className}`}>
      {from && <input type="hidden" name="from" value={from} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">Equipment name
          <input name="name" required maxLength={120} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Brand (optional)
          <input name="brand" maxLength={100} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Model / serial number
          <input name="model_serial" maxLength={200} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Manuals (PDF, optional, up to {MAX_EQUIPMENT_MANUALS})
          <input type="file" name="manual" accept="application/pdf,.pdf" multiple className={field} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">Pictures (optional, up to {MAX_EQUIPMENT_IMAGES}, JPEG, PNG or WebP)
        <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Spare parts (optional)
        <textarea name="spare_parts" rows={2} maxLength={2000} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">Notes (optional)
        <textarea name="notes" rows={2} maxLength={2000} className={field} />
      </label>
      {!storage && <p className="text-sm text-warn">File storage is not set up yet, so manuals and pictures cannot be uploaded. Set <code>FILES_DIR</code> to a mounted volume first.</p>}
      <button className={primary}>Add equipment</button>
    </form>
  );
}
