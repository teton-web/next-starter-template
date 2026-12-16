import { siteIdentity } from "../../lib/site-identity"
import * as React from "react"
import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components"
import { fontFamily, theme } from "./theme"

type BrandedEmailProps = {
  preview: string
  children: React.ReactNode
}

const main: React.CSSProperties = {
  backgroundColor: theme.background,
  fontFamily,
  margin: 0,
  padding: "32px 0",
}

const container: React.CSSProperties = {
  backgroundColor: theme.card,
  border: `1px solid ${theme.border}`,
  borderRadius: "12px",
  margin: "0 auto",
  maxWidth: "600px",
  overflow: "hidden",
}

const header: React.CSSProperties = {
  backgroundColor: theme.card,
  borderBottom: `1px solid ${theme.border}`,
  padding: "24px 32px",
  textAlign: "center",
}

const content: React.CSSProperties = {
  padding: "32px",
}

const footer: React.CSSProperties = {
  padding: "0 32px 32px",
}

const footerText: React.CSSProperties = {
  color: theme.footerText,
  fontSize: "12px",
  lineHeight: "18px",
  margin: "0 0 4px",
}


export function BrandedEmail({ preview, children }: BrandedEmailProps) {
  const { name, locale, logo, origin, supportEmail } = siteIdentity()
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={header}>
            {logo && <Img src={origin + logo} width="32" height="32" alt="" />}
            <Text style={{ ...footerText, fontSize: "16px", fontWeight: 700, color: theme.text, margin: 0 }}>
              {name}
            </Text>
          </Section>
          <Section style={content}>{children}</Section>
          <Hr style={{ borderColor: theme.border, margin: "0 32px" }} />
          <Section style={footer}>
            {supportEmail && <Link href={"mailto:" + supportEmail} style={footerText}>{supportEmail}</Link>}
            <Text style={{ ...footerText, paddingTop: "16px" }}>
              This message was requested through {name}.
            </Text>
            <Text style={footerText}>
              &copy; {new Date().getFullYear()} {name}. All rights reserved.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  )
}

export function EmailButton({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) {
  return (
    <Button
      href={href}
      style={{
        backgroundColor: theme.primary,
        borderRadius: "8px",
        color: "#FFFFFF",
        display: "inline-block",
        fontSize: "16px",
        fontWeight: 600,
        padding: "12px 28px",
        textDecoration: "none",
      }}
    >
      {children}
    </Button>
  )
}

export const emailStyles = {
  heading: {
    color: theme.text,
    fontSize: "22px",
    fontWeight: 700,
    lineHeight: "30px",
    margin: "0 0 16px",
  } as React.CSSProperties,
  paragraph: {
    color: theme.mutedText,
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 16px",
  } as React.CSSProperties,
  buttonWrap: {
    margin: "24px 0",
  } as React.CSSProperties,
  fineprint: {
    color: theme.footerText,
    fontSize: "13px",
    lineHeight: "20px",
    margin: "16px 0 0",
  } as React.CSSProperties,
  link: {
    color: theme.primary,
    wordBreak: "break-all",
  } as React.CSSProperties,
}
