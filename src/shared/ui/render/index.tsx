import { createElement, forwardRef, type ComponentPropsWithoutRef, type ComponentType, type JSX } from "react";
import { twMerge } from "tailwind-merge";

type IntrinsicTag = keyof JSX.IntrinsicElements;
type ExtendableProps = { className?: string };

const mergeClassName = (baseClassName = "", className?: string) => twMerge(baseClassName, className ?? "");

// undefined로 넘어온 prop이 기본값을 지우지 않게 한다.
const applyDefaultProps = <Props extends object>(defaultProps: Partial<Props> | undefined, props: Props): Props => {
  if (!defaultProps) {
    return props;
  }

  const merged: Record<string, unknown> = { ...defaultProps, ...props };

  for (const [key, value] of Object.entries(defaultProps)) {
    if (merged[key] === undefined) {
      merged[key] = value;
    }
  }

  return merged as Props;
};

const createPrimitive = <Tag extends IntrinsicTag>(
  tag: Tag,
  baseClassName = "",
  defaultProps?: Partial<ComponentPropsWithoutRef<Tag>>,
) => {
  const Primitive = forwardRef<unknown, ComponentPropsWithoutRef<Tag>>(({ className, ...props }, ref) =>
    createElement(tag, {
      ...applyDefaultProps(defaultProps, props as ComponentPropsWithoutRef<Tag>),
      ref,
      className: mergeClassName(baseClassName, className as string | undefined),
    }),
  );

  Primitive.displayName = `Render(${tag})`;

  return Primitive;
};

const extend = <Props extends ExtendableProps>(Component: ComponentType<Props>, baseClassName = "") => {
  const RenderedComponent = ({ className, ...props }: Props) => (
    <Component {...(props as Props)} className={mergeClassName(baseClassName, className)} />
  );

  RenderedComponent.displayName = `Render(${Component.displayName ?? Component.name ?? "Component"})`;

  return RenderedComponent;
};

const createIntrinsicRenderer =
  <Tag extends IntrinsicTag>(tag: Tag, defaultProps?: Partial<ComponentPropsWithoutRef<Tag>>) =>
  (baseClassName = "") =>
    createPrimitive(tag, baseClassName, defaultProps);

// 매장 사진은 원본 그대로 내려와서 한 장이 수백 KB다. 화면에서 먼 이미지는 가까워질 때 받고, 디코딩이 스크롤을 막지 않게 한다.
// 첫 화면의 대표 이미지는 쓰는 쪽에서 loading="eager"로 덮어쓴다.
const LAZY_IMAGE_PROPS = { loading: "lazy", decoding: "async" } as const;

const render = {
  a: createIntrinsicRenderer("a"),
  article: createIntrinsicRenderer("article"),
  button: createIntrinsicRenderer("button"),
  div: createIntrinsicRenderer("div"),
  figure: createIntrinsicRenderer("figure"),
  form: createIntrinsicRenderer("form"),
  h1: createIntrinsicRenderer("h1"),
  h2: createIntrinsicRenderer("h2"),
  iframe: createIntrinsicRenderer("iframe"),
  img: createIntrinsicRenderer("img", LAZY_IMAGE_PROPS),
  input: createIntrinsicRenderer("input"),
  label: createIntrinsicRenderer("label"),
  main: createIntrinsicRenderer("main"),
  p: createIntrinsicRenderer("p"),
  section: createIntrinsicRenderer("section"),
  span: createIntrinsicRenderer("span"),
  textarea: createIntrinsicRenderer("textarea"),
  extend,
};

export default render;
