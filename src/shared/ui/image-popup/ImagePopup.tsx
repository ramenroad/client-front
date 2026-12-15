import { useEffect, useRef, type ReactNode } from "react";
import { IconClose, IconNavLeft, IconNavRight } from "@/shared/ui/icon";
import render from "@/shared/ui/render";

interface ImagePopupProps {
  isOpen: boolean;
  onClose: () => void;
  images: string[];
  selectedIndex: number;
  onIndexChange: (index: number) => void;
  title?: string;
  children?: ReactNode;
}

export const ImagePopup = ({
  isOpen,
  onClose,
  images,
  selectedIndex,
  onIndexChange,
  title,
  children,
}: ImagePopupProps) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;

    if (isOpen && container) {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      container.style.marginRight = `${scrollbarWidth}px`;
    }

    return () => {
      if (container) {
        container.style.marginRight = "0px";
      }
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  return (
    <PopupContainer ref={containerRef}>
      <PopupHeader>
        <CloseButtonWrapper onClick={onClose}>
          <IconClose width={14} height={14} color="#FFFFFF" />
        </CloseButtonWrapper>
        {title ? (
          <Title>{title}</Title>
        ) : (
          <ImageCounter>
            {selectedIndex + 1}/{images.length}
          </ImageCounter>
        )}
      </PopupHeader>
      <PopupContent>
        {selectedIndex > 0 && (
          <NavButtonLeft onClick={() => onIndexChange(selectedIndex - 1)}>
            <IconNavLeft />
          </NavButtonLeft>
        )}
        <PopUpImage src={images[selectedIndex]} alt="popup" />
        {selectedIndex < images.length - 1 && (
          <NavButtonRight onClick={() => onIndexChange(selectedIndex + 1)}>
            <IconNavRight />
          </NavButtonRight>
        )}
        {children && <ChildrenWrapper>{children}</ChildrenWrapper>}
      </PopupContent>
    </PopupContainer>
  );
};

const PopupContainer = render.div("relative flex flex-col items-center w-full h-screen bg-black");

const PopupHeader = render.div("relative flex w-full min-h-44 justify-center items-center mt-32");

const CloseButtonWrapper = render.div(
  "absolute top-10 left-20 flex items-center justify-center w-24 h-24 cursor-pointer",
);

const PopupContent = render.div("flex flex-col h-full w-full max-w-frame relative gap-4 items-start justify-center");

const ImageCounter = render.div("text-white font-16-sb");

const Title = render.div("text-white font-16-sb");

const PopUpImage = render.img("w-full h-fit object-cover");

const NavButtonLeft = render.button(
  "absolute top-1/2 -translate-y-1/2 left-4 transform bg-transparent border-none cursor-pointer",
);

const NavButtonRight = render.button(
  "absolute top-1/2 -translate-y-1/2 right-4 transform bg-transparent border-none cursor-pointer",
);

const ChildrenWrapper = render.div("absolute bottom-20 left-20");
