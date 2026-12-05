import { colors, mediaSmall } from "app/client/ui2018/cssVars";

import { DomContents, DomElementArg, styled } from "grainjs";

export function buildFormMessagePage(buildBody: () => DomContents, ...args: DomElementArg[]) {
  return cssFormMessagePage(
    cssFormMessage(
      cssFormMessageBody(
        buildBody(),
      ),
    ),
    ...args,
  );
}

export const cssFormMessageImageContainer = styled("div", `
  margin-top: 28px;
  display: flex;
  justify-content: center;
`);

export const cssFormMessageImage = styled("img", `
  height: 100%;
  width: 100%;
`);

export const cssFormMessageText = styled("p", `
  color: ${colors.dark};
  text-align: center;
  font-weight: 600;
  font-size: 16px;
  line-height: 24px;
  margin-top: 32px;
  margin-bottom: 24px;
`);

const cssFormMessagePage = styled("div", `
  padding: 16px;
`);

const cssFormMessage = styled("div", `
  display: flex;
  flex-direction: column;
  align-items: center;
  background-color: white;
  border: 1px solid ${colors.darkGrey};
  border-radius: 3px;
  max-width: 600px;
  margin: 0px auto;
`);

const cssFormMessageBody = styled("main", `
  width: 100%;
  padding: 20px 48px 20px 48px;

  @media ${mediaSmall} {
    & {
      padding: 20px;
    }
  }
`);
