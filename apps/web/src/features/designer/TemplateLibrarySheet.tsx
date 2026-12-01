import { type LibraryTemplate, LIBRARY_TEMPLATES, TEMPLATE_CATEGORIES } from '@habit/shared';
import { Sheet } from '../../components/Sheet';

interface TemplateLibrarySheetProps {
  onChoose: (template: LibraryTemplate) => void;
  onClose: () => void;
}

/**
 * The habit template library (Module 1 §9): ready-made Four Laws designs by theme. Choosing one
 * fills in the whole design to edit; nothing is saved until the wizard is.
 */
export function TemplateLibrarySheet({ onChoose, onClose }: TemplateLibrarySheetProps) {
  return (
    <Sheet
      title="Template library"
      description="Start from a complete design, then make it yours."
      onClose={onClose}
    >
      <div className="flex flex-col gap-5 px-5 pb-6 md:px-6">
        {TEMPLATE_CATEGORIES.map((category) => (
          <section key={category.id} aria-labelledby={`tpl-${category.id}`}>
            <h3 id={`tpl-${category.id}`} className="mb-2 text-sm font-semibold text-ink-muted">
              {category.label}
            </h3>
            <ul className="flex flex-col gap-2">
              {LIBRARY_TEMPLATES.filter((template) => template.category === category.id).map(
                (template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      onClick={() => onChoose(template)}
                      className="press flex min-h-11 w-full items-start gap-3 rounded-xl border border-line p-3 text-left hover:bg-surface-muted"
                    >
                      <span aria-hidden="true" className="text-2xl">
                        {template.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium">{template.title}</span>
                        <span className="block text-sm text-ink-muted">{template.summary}</span>
                        <span className="mt-1 block text-xs text-ink-muted">
                          {template.kind === 'build' ? 'Build' : 'Break'}
                        </span>
                      </span>
                    </button>
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
