import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import type { RichInline, RichLeaf, RichNode } from '@finnit/core/advisor/rich-text';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { AdvisorBlockView } from '../blocks/block-view';

const LINE = { lineHeight: 24 };
const tabular = { fontVariant: ['tabular-nums' as const] };

function Leaf({ leaf }: { leaf: RichLeaf }) {
  if (leaf.type === 'text') return leaf.text;
  // A figure: always bold, so it stands out from the words around it.
  return (
    <Text weight="bold" className="text-base" style={tabular}>
      {leaf.text}
    </Text>
  );
}

function Inlines({ items }: { items: RichInline[] }) {
  return (
    <>
      {items.map((item, i) =>
        item.type === 'bold' ? (
          <Text key={i} weight="bold" className="text-base">
            {item.children.map((leaf, j) => (
              <Leaf key={j} leaf={leaf} />
            ))}
          </Text>
        ) : (
          <Leaf key={i} leaf={item} />
        ),
      )}
    </>
  );
}

/**
 * The assistant's answer from core's `parseRichText` nodes: paragraphs,
 * bullet lists, bold, figures (formatted and masked by core) and blocks
 * where the text places them. Text stays text: no links or markup.
 */
export function RichText({ nodes, format }: { nodes: RichNode[]; format: AdvisorFormatContext }) {
  return (
    <TwView className="gap-2.5">
      {nodes.map((node, i) => {
        if (node.type === 'block') return <AdvisorBlockView key={node.id} block={node.block} format={format} />;
        if (node.type === 'list') {
          return (
            <TwView key={i} className="gap-1">
              {node.items.map((item, j) => (
                <TwView key={j} className="flex-row gap-2 pr-1">
                  <Text className="text-base" style={LINE}>
                    •
                  </Text>
                  <Text className="flex-1 text-base" style={LINE}>
                    <Inlines items={item} />
                  </Text>
                </TwView>
              ))}
            </TwView>
          );
        }
        return (
          <Text key={i} className="text-base" style={LINE}>
            <Inlines items={node.children} />
          </Text>
        );
      })}
    </TwView>
  );
}
